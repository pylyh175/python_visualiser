/* ═══════════════ Dynamic programming pane (generic renderer) ═══════════════
   2026-12-03 coin change design. Draws any DP problem registered in dps.js
   from its facts module's frames (contract in dpFacts.js) with the pointer
   kit's DOM layer: the table as one row of cells (value, a small sub label,
   index below), markers under it, arcs over it from the cells a value is built
   from, a candidate bubble over the cell being filled, a tray of the choices
   tried (coins), the recurrence filled in, extra rows aligned to the cells
   (greedy, a pass ladder) and what a walk back collected. Hovering a cell
   shows its frozen recurrence and how its answer is built, back to 0. Nothing
   here knows a problem. */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { hideOutTabsAll } from '../kits/shared.js';
import {
  ensureView, showMessage, beginFrame, syncCells, placeMarkers, cellAt, flash,
  ptrChip, setCaption, setLegend, fitCells, gapSpec,
} from '../kits/pointerKit.js';

const TONE = { good: 'tp-cap-good', warn: 'tp-cap-warn' };
const HELD_TAGS = new Set(['inf', 'unset', 'final', 'walk', 'wall', 'start', 'finish', 'dead', 'route']);   // what a held frame still shows
const ARC_MAX = 54;   // tallest arc (px): the track's top padding leaves room for it

export const dpIds = (d) => ({ tabEl: `tabDp-${d.tab}`, bodyEl: `dpBody-${d.tab}` });

const memo = new Map();
function framesFor(d) {
  let m = memo.get(d);
  if (!m || m.steps !== state.steps || m.code !== state.runCode) {
    const scan = d.facts.scan(state.runCode);
    m = { steps: state.steps, code: state.runCode, scan, frames: scan ? d.facts.analyse(state.steps, scan) : [] };
    memo.set(d, m);
  }
  return m;
}

function resolve(frames, idx) {
  if (frames[idx]) return { f: frames[idx], step: idx, frozen: false };
  for (let k = idx - 1; k >= 0; k--) if (frames[k]) return { f: frames[k], step: k, frozen: true };
  for (let k = idx + 1; k < frames.length; k++) if (frames[k]) return { f: frames[k], step: k, frozen: true };
  return null;
}

// One-time engage per run: jump to the first step with a frame and open the tab.
export function engageDpPane(d) {
  if (!state.steps.length || state.userTab || state.dpAnnounced) return;
  const { frames } = framesFor(d);
  const at = frames[state.idx] ? state.idx : frames.findIndex(Boolean);
  if (at < 0) return;
  state.idx = at;
  state.dpAnnounced = true;
  state.outTab = d.tab;
}

// The cells drawn: all, else a window holding the markers and arc ends; when
// they do not fit, the rightmost (the cell being filled) wins.
function windowFor(n, idxs, fit) {
  if (n <= fit) return [0, n];
  if (!idxs.length) return [0, fit];
  const lo = Math.min(...idxs), hi = Math.max(...idxs);
  let s = Math.max(0, Math.min(lo - 1, n - fit));
  if (hi >= s + fit) s = Math.min(n - fit, hi - fit + 2);
  return [s, s + fit];
}

const hueCls = (h) => (h == null ? '' : ` dp-hue-${h}`);
const workHtml = (w) => (w || []).map((p) => `<span${p.cls ? ` class="dp-w-${p.cls}"` : ''}>${escapeHtml(p.text)}</span>`).join('');

// The extra parts of the pane, built once around the pointer kit's skeleton.
function ensureParts(v) {
  if (v.dp) return v.dp;
  v.track.classList.add('dp-track');
  const mk = (cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; return e; };
  const tray = mk('dp-tray'), work = mk('dp-work'), rows = mk('dp-rows'), used = mk('dp-used');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'dp-arcs');
  const bubble = mk('dp-float');
  bubble.hidden = true;
  v.track.before(tray);
  v.track.prepend(svg);
  v.track.append(bubble);
  v.track.after(work);
  work.after(rows);
  rows.after(used);
  v.dp = { tray, work, rows, used, svg, bubble, hover: null };
  // Hover a cell: its frozen recurrence and how its answer is built.
  v.array.addEventListener('mouseover', (e) => {
    const c = e.target.closest('[data-idx]');
    const k = c ? Number(c.dataset.idx) : null;
    if (k !== v.dp.hover) { v.dp.hover = k; v.dp.redraw && v.dp.redraw(); }
  });
  v.array.addEventListener('mouseleave', () => { if (v.dp.hover != null) { v.dp.hover = null; v.dp.redraw && v.dp.redraw(); } });
  return v.dp;
}

// Arcs over the cells: a quadratic curve from the top of one cell to another,
// its label at the apex; an end outside the drawn window starts at the edge.
function drawArcs(v, parts, arcs, win, animate) {
  const svg = parts.svg;
  const base = v.track.getBoundingClientRect();
  if (!base.width) { svg.innerHTML = ''; return; }
  const top = v.array.getBoundingClientRect().top - base.top;
  svg.setAttribute('width', String(Math.round(base.width)));
  svg.setAttribute('height', String(Math.round(top + 2)));
  const xOf = (k) => {
    const c = cellAt(v, k);
    if (c) { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2 - base.left, edge: false }; }
    return { x: k < win[0] ? 4 : base.width - 4, edge: true };
  };
  let html = '<defs>';
  const head = (id, cls) => `<marker id="${id}" class="dp-ah ${cls}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z"/></marker>`;
  for (const st of ['try', 'win', 'lose', 'tie', 'wrap', 'walk', 'chain']) html += head(`dp-ah-${st}`, `dp-ah-${st}`);
  for (const h of new Set(arcs.map((a) => a.hue).filter((x) => x != null))) html += head(`dp-ah-hue-${h}`, `dp-hue-${h}`);
  html += '</defs>';
  for (const a of arcs) {
    const p = xOf(a.from), q = xOf(a.to);
    if (p.edge && q.edge) continue;
    const y = top - 1, h = Math.min(ARC_MAX, 16 + Math.abs(q.x - p.x) * 0.3);
    const mx = (p.x + q.x) / 2, my = y - h;
    const label = p.edge ? `${a.label} ← from ${a.from}` : a.label;
    const ah = a.hue != null ? `dp-ah-hue-${a.hue}` : `dp-ah-${a.state}`;
    html += `<path class="dp-arc dp-arc-${a.state}${hueCls(a.hue)}${animate ? ' dp-arc-new' : ''}" d="M ${p.x} ${y} Q ${mx} ${my} ${q.x} ${y}" marker-end="url(#${ah})" pathLength="1"/>`;
    html += `<text class="dp-arc-label dp-arc-label-${a.state}" x="${mx}" y="${y - h / 2 - 3}">${escapeHtml(label)}</text>`;
  }
  if (svg._html !== html) { svg.innerHTML = html; svg._html = html; }
}

function placeBubble(v, parts, fl) {
  const el = parts.bubble;
  const cell = fl ? cellAt(v, fl.idx) : null;
  if (!cell) { el.hidden = true; return; }
  const base = v.track.getBoundingClientRect(), r = cell.getBoundingClientRect();
  el.hidden = false;
  el.textContent = fl.text;
  el.style.left = `${r.left + r.width / 2 - base.left}px`;
  el.style.top = `${r.top - base.top - 24}px`;
}

function caption(v, f, r) {
  let cap;
  const ranChip = !r.frozen && f.ran ? `<code class="dp-ran" title="the line that just ran">L${f.ran.line} ${escapeHtml(f.ran.text)}</code> ` : '';
  if (r.frozen && f.event === 'done' && r.step < state.idx) cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
  else if (r.frozen) cap = `<span class="tp-cap-muted">⏸ holding step ${r.step + 1}'s table — this step runs outside the DP function</span>`;
  else {
    cap = `${ranChip}<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
    if (f.warn) cap += ` <span class="tp-cap-warn">⚠ ${escapeHtml(f.warn)}</span>`;
    if (f.note) cap += ` <span class="tp-cap-muted">✎ ${escapeHtml(f.note)}</span>`;
  }
  const cells = f.grid ? f.grid.rows.flatMap((row) => row.values) : f.values;
  if (cells.some((x) => x.startsWith('… +'))) cap += ' <span class="tp-cap-muted">(the tracer records the first 100 cells)</span>';
  setCaption(v, cap);
}

export function renderDpPane(d) {
  const { tabEl, bodyEl } = dpIds(d);
  const body = els[bodyEl];
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els[tabEl].hidden = false;
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== d.tab;
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }

  const { scan, frames } = framesFor(d);
  const r = resolve(frames, state.idx);
  if (!r) {
    state.lastValidFrame = -1;
    showMessage(body, d.facts.NEEDS, 'Use Prev/Next to navigate.');
    return;
  }
  state.lastValidFrame = r.step;
  if (r.f.grid) { renderGrid(d, body, scan, r); return; }
  const f = r.f, n = f.values.length, markers = f.markers || [];
  const v = ensureView(body, 'cells');
  const parts = ensureParts(v);
  const fr = beginFrame(v);
  const animate = fr.newStep && !r.frozen;
  const fit = fitCells(v);
  v.lastFit = fit;

  v.strip.innerHTML = `<span class="tp-arr">${escapeHtml(f.name)}[${n}]</span>${
    markers.map((m) => ptrChip(m.name, m.idx, escapeHtml(f.values[m.idx]), m.role)).join('')}${
    (f.badges || []).map((b) => `<span class="tp-badge${b.tone ? ` tp-badge-${b.tone}` : ''}"${b.title ? ` title="${escapeHtml(b.title)}"` : ''}>${escapeHtml(b.text)}</span>`).join('')}`;
  caption(v, f, r);
  setLegend(v, d.facts.legend(scan).map(([tag, text]) => [`dp-sw-${tag}`, text]));

  // The tray of choices and the walk back's haul.
  const tray = !r.frozen && f.tray ? `<span class="dp-tray-label">${escapeHtml(f.tray.label)}</span>${f.tray.items.map((it) => `<span class="dp-coin dp-coin-${it.state}${hueCls(it.hue)}">${escapeHtml(it.text)}${it.badge ? `<small>${escapeHtml(it.badge)}</small>` : ''}</span>`).join('')}` : '';
  if (parts.tray._html !== tray) { parts.tray.innerHTML = tray; parts.tray._html = tray; parts.tray.hidden = !tray; }
  const used = f.used ? `<span class="dp-tray-label">${escapeHtml(f.used.label)}</span>${f.used.items.map((x, q) => `<span class="dp-coin dp-coin-win${hueCls(f.used.hues && f.used.hues[q])}">${escapeHtml(x)}</span>`).join('') || '<span class="dp-empty">[ ]</span>'}${f.used.note ? `<span class="dp-used-note">${escapeHtml(f.used.note)}</span>` : ''}` : '';
  if (parts.used._html !== used) { parts.used.innerHTML = used; parts.used._html = used; parts.used.hidden = !used; }

  // Cells in the window that holds the markers and arc ends.
  const idxs = [...markers.map((m) => m.idx), ...(f.arcs || []).flatMap((a) => [a.from, a.to])];
  const win = windowFor(n, idxs, fit);
  const specsFor = (cellHtml, clsOf) => {
    const sp = [];
    if (win[0] > 0) sp.push(gapSpec('gap-lo', win[0]));
    for (let k = win[0]; k < win[1]; k++) sp.push({ key: `c${k}`, idx: k, cls: clsOf(k), html: cellHtml(k) });
    if (win[1] < n) sp.push(gapSpec('gap-hi', n - win[1]));
    return sp;
  };

  const draw = () => {
    const hk = parts.hover;
    const chain = hk != null && f.chains ? f.chains[hk] : null;
    const onChain = new Set(chain ? chain.cells : []);
    syncCells(v.array, specsFor(
      (k) => `${f.strike && f.strike.idx === k && !r.frozen ? `<s class="dp-old">${escapeHtml(f.strike.old)}</s>` : ''}<span class="dp-val">${escapeHtml(f.values[k])}</span><span class="dp-sub${hueCls(f.hues && f.hues[k])}">${escapeHtml((f.subs && f.subs[k]) || '')}</span>`,
      (k) => {
        const tags = (f.tags && f.tags[k]) || [];
        return ['tp-cell', 'dp-cell', ...(r.frozen ? tags.filter((t) => HELD_TAGS.has(t)) : tags).map((t) => `dp-${t}`),
          ...(onChain.has(k) ? ['dp-hl'] : []), ...(hk === k ? ['dp-hover'] : [])].join(' ');
      },
    ));
    // Rows aligned to the cells.
    const rowsHtml = (f.rows || []).map((row) => `<div class="dp-row"${row.title ? ` title="${escapeHtml(row.title)}"` : ''}><div class="dp-row-label">${escapeHtml(row.label)}</div><div class="dp-row-cells">${
      specsFor((k) => escapeHtml(row.values[k]), (k) => ['dp-rcell', ...((row.tags && row.tags[k]) || []).map((t) => `dp-${t}`)].join(' '))
        .map((s) => (s.idx == null ? `<span class="${s.cls}">${escapeHtml(s.text)}</span>` : `<span class="${s.cls}">${s.html}</span>`)).join('')}</div></div>`).join('');
    if (parts.rows._html !== rowsHtml) { parts.rows.innerHTML = rowsHtml; parts.rows._html = rowsHtml; }
    // The recurrence: live, or the hovered cell's frozen one and its chain.
    let work = '';
    if (hk != null) {
      const why = f.why && f.why[hk];
      const ch = chain && chain.text ? chain.text : chain ? `${hk} = ${chain.picks.map((p) => p.slice(1)).join(' + ')}${chain.derived ? ' (derived from the table)' : ''}` : f.values[hk] === '∞' ? `${hk} cannot be made` : '';
      work = `<span class="dp-w-label">${escapeHtml(f.name)}[${hk}]</span>${why ? workHtml(why) : `<span class="dp-w-muted">${escapeHtml(f.values[hk])}</span>`}${ch ? `<span class="dp-w-chain">${escapeHtml(ch)}</span>` : ''}`;
    } else if (!r.frozen && f.work) work = workHtml(f.work);
    if (parts.work._html !== work) { parts.work.innerHTML = work; parts.work._html = work; }
    parts.work.hidden = !work;
    // Arcs: the frame's own, or the hovered cell's chain.
    const arcs = chain ? chain.cells.slice(1).map((c, q) => ({ from: c, to: chain.cells[q], label: chain.picks[q], state: 'chain', hue: chain.hues ? chain.hues[q] : null }))
      : r.frozen ? [] : (f.arcs || []);
    drawArcs(v, parts, arcs, win, animate && hk == null);
    placeBubble(v, parts, r.frozen || hk != null ? null : f.float);
  };
  parts.redraw = () => { draw(); placeMarkers(v, markers, false); };
  draw();
  placeMarkers(v, markers, animate);
  if (!v.arcRo && typeof ResizeObserver !== 'undefined') {
    v.arcRo = new ResizeObserver(() => parts.redraw && parts.redraw());
    v.arcRo.observe(v.track);
  }

  if (!animate) return;
  for (const k of f.writes || []) flash(cellAt(v, k), 'dp-drop');
  for (const x of f.flashes || []) flash(cellAt(v, x.idx), x.cls);
}

/* ───────────── 2D tables (0/1 knapsack): a grid of rows × columns ─────────────
   Row labels on the left (the item each row decides), capacity columns, the
   cell being filled outlined, the cells it reads shaded, straight arrows from
   them (skip: from above; take: from the row above, w columns left), the walk
   back as a path up the rows. Hover a cell: its frozen recurrence and its own
   walk back. Columns are windowed like the 1D cells. */

function ensureGridView(body) {
  const old = body._dpGrid;
  if (old && body.contains(old.grid)) return old;
  if (body._tpView && body._tpView.ro) body._tpView.ro.disconnect();
  body._tpView = null;
  body.innerHTML = `
    <div class="tp-head"><div class="tp-strip"></div></div>
    <div class="tp-caption" aria-live="polite"></div>
    <div class="dp-tray" hidden></div>
    <div class="dp-gridwrap"><svg class="dp-arcs dp-grid-arrows"></svg><div class="dp-grid"></div><div class="dp-float" hidden></div></div>
    <div class="dp-routes" hidden><button type="button" class="dp-route-prev" aria-label="previous route">◀</button><span class="dp-route-text"></span><button type="button" class="dp-route-next" aria-label="next route">▶</button></div>
    <div class="dp-work" hidden></div>
    <div class="dp-used" hidden></div>
    <div class="tp-legend"></div>`;
  const q = (sel) => body.querySelector(sel);
  const gv = {
    body, strip: q('.tp-strip'), caption: q('.tp-caption'), tray: q('.dp-tray'), wrap: q('.dp-gridwrap'), svg: q('.dp-grid-arrows'),
    grid: q('.dp-grid'), bubble: q('.dp-float'), work: q('.dp-work'), used: q('.dp-used'), legend: q('.tp-legend'),
    routes: q('.dp-routes'), routeText: q('.dp-route-text'),
    flights: [], lastStep: -1, stepsRef: null, legendHtml: null, hover: null, redraw: null, routeAt: 0, routeStep: -1,
  };
  // The route stepper: one start-to-finish route at a time.
  q('.dp-route-prev').addEventListener('click', () => { gv.routeAt--; gv.redraw && gv.redraw(); });
  q('.dp-route-next').addEventListener('click', () => { gv.routeAt++; gv.redraw && gv.redraw(); });
  gv.grid.addEventListener('mouseover', (e) => {
    const c = e.target.closest('[data-cell]');
    const k = c ? c.dataset.cell : null;
    if (k !== gv.hover) { gv.hover = k; gv.redraw && gv.redraw(); }
  });
  gv.grid.addEventListener('mouseleave', () => { if (gv.hover != null) { gv.hover = null; gv.redraw && gv.redraw(); } });
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = 0;
    gv.ro = new ResizeObserver(() => { const w = gv.wrap.clientWidth; if (w !== lastW) { lastW = w; gv.redraw && gv.redraw(); } });
    gv.ro.observe(gv.wrap);
  }
  body._dpGrid = gv;
  return gv;
}

const setHtml = (el, html) => { if (el._html !== html) { el.innerHTML = html; el._html = html; } el.hidden = !html; };

function drawGridArrows(gv, arrows, win, animate) {
  const base = gv.wrap.getBoundingClientRect();
  if (!base.width) { gv.svg.innerHTML = ''; return; }
  gv.svg.setAttribute('width', String(Math.round(gv.grid.scrollWidth)));
  gv.svg.setAttribute('height', String(Math.round(gv.grid.scrollHeight)));
  const ox = base.left - gv.wrap.scrollLeft, oy = base.top;
  const at = (p) => {
    const el = gv.grid.querySelector(`[data-cell="${p[0]},${p[1]}"]`);
    if (el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - ox, y: r.top + r.height / 2 - oy, edge: false, h: r.height, w: r.width }; }
    const row = gv.grid.querySelector(`[data-row="${p[0]}"]`);
    if (!row) return null;
    const r = row.getBoundingClientRect(), lab = gv.grid.querySelector('.dp-glabel').getBoundingClientRect();
    return { x: p[1] < win[0] ? lab.right - ox + 4 : gv.grid.scrollWidth - 4, y: r.top + r.height / 2 - oy, edge: true, h: r.height, w: 0 };
  };
  const head = (id, cls) => `<marker id="${id}" class="dp-ah ${cls}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z"/></marker>`;
  let html = '<defs>';
  for (const st of ['try', 'win', 'lose', 'tie', 'wrap', 'walk', 'chain']) html += head(`dpg-ah-${st}`, `dp-ah-${st}`);
  for (const h of new Set(arrows.map((a) => a.hue).filter((x) => x != null))) html += head(`dpg-ah-hue-${h}`, `dp-hue-${h}`);
  html += '</defs>';
  for (const a of arrows) {
    const p = at(a.from), q = at(a.to);
    if (!p || !q || (p.edge && q.edge)) continue;
    // Shorten both ends so the arrow runs between the cells, not over their values.
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    // Distance from a cell's centre to its border along the arrow.
    const toEdge = (pt) => Math.min(pt.w ? pt.w / 2 / Math.max(Math.abs(ux), 1e-9) : Infinity, pt.h / 2 / Math.max(Math.abs(uy), 1e-9));
    const s1 = p.edge ? p : { x: p.x + ux * toEdge(p), y: p.y + uy * toEdge(p) };
    const s2 = { x: q.x - ux * (toEdge(q) + 1), y: q.y - uy * (toEdge(q) + 1) };
    const ah = a.hue != null ? `dpg-ah-hue-${a.hue}` : `dpg-ah-${a.state}`;
    html += `<path class="dp-arc dp-arc-${a.state}${a.hue != null ? ` dp-hue-${a.hue}` : ''}${animate ? ' dp-arc-new' : ''}" d="M ${s1.x} ${s1.y} L ${s2.x} ${s2.y}" marker-end="url(#${ah})" pathLength="1"/>`;
    if (a.label) {
      const mx = (s1.x + s2.x) / 2, my = (s1.y + s2.y) / 2;
      const off = Math.abs(dx) < 4 ? 6 : 0;   // a vertical arrow: label beside it, in the row gap
      html += `<text class="dp-arc-label dp-arc-label-${a.state}" x="${mx + off}" y="${my + (off ? 3 : -3)}" text-anchor="${off ? 'start' : 'middle'}">${escapeHtml(p.edge ? `${a.label} ← from ${a.from[1]}` : a.label)}</text>`;
    }
  }
  if (gv.svg._html !== html) { gv.svg.innerHTML = html; gv.svg._html = html; }
}

function renderGrid(d, body, scan, r) {
  const f = r.f, G = f.grid, cols = G.header.length;
  const gv = ensureGridView(body);
  const fr = beginFrame(gv);
  const animate = fr.newStep && !r.frozen;

  gv.strip.innerHTML = `<span class="tp-arr">${escapeHtml(f.name)}[${G.rows.length}][${cols}]</span>${
    (f.badges || []).map((b) => `<span class="tp-badge${b.tone ? ` tp-badge-${b.tone}` : ''}"${b.title ? ` title="${escapeHtml(b.title)}"` : ''}>${escapeHtml(b.text)}</span>`).join('')}`;
  caption(gv, f, r);
  setLegend(gv, d.facts.legend(scan).map(([tag, text]) => [`dp-sw-${tag}`, text]));
  setHtml(gv.tray, !r.frozen && f.tray ? `<span class="dp-tray-label">${escapeHtml(f.tray.label)}</span>${f.tray.items.map((it) => `<span class="dp-coin dp-coin-${it.state}${hueCls(it.hue)}">${escapeHtml(it.text)}${it.badge ? `<small>${escapeHtml(it.badge)}</small>` : ''}</span>`).join('')}` : '');
  setHtml(gv.used, f.used ? `<span class="dp-tray-label">${escapeHtml(f.used.label)}</span>${f.used.items.map((x, q) => `<span class="dp-coin dp-coin-win${hueCls(f.used.hues && f.used.hues[q])}">${escapeHtml(x)}</span>`).join('') || '<span class="dp-empty">[ ]</span>'}${f.used.note ? `<span class="dp-used-note">${escapeHtml(f.used.note)}</span>` : ''}` : '');

  const draw = () => {
    const hk = gv.hover;
    const chain = hk != null && G.chains ? G.chains[hk] : null;
    const onChain = new Set(chain ? [...chain.cells, ...(chain.region || [])].map((p) => p.join()) : []);
    // The route stepper (a finished maze): which route is drawn.
    const RT = G.routes && G.routes.list.length ? G.routes : null;
    if (RT) gv.routeAt = ((gv.routeAt % RT.list.length) + RT.list.length) % RT.list.length;
    const route = RT ? RT.list[gv.routeAt] : null;
    gv.routes.hidden = !G.routes;
    if (G.routes) gv.routeText.textContent = route ? `route ${gv.routeAt + 1} of ${G.routes.label}: ${route.text}` : `no route: ${G.routes.label}`;
    gv.routes.querySelectorAll('button').forEach((b) => { b.disabled = !RT || RT.list.length < 2; });
    // Columns drawn: all, else a window holding the focus cell and arrow ends.
    const fit = Math.max(4, Math.floor(((gv.wrap.clientWidth || body.clientWidth || 600) - 100) / 40));
    const idxs = [...(G.focus ? [G.focus[1]] : []), ...G.arrows.flatMap((a) => [a.from[1], a.to[1]])];
    const win = windowFor(cols, idxs, fit);
    const ks = [];
    if (win[0] > 0) ks.push({ gap: 'lo', n: win[0] });
    for (let k = win[0]; k < win[1]; k++) ks.push({ k });
    if (win[1] < cols) ks.push({ gap: 'hi', n: cols - win[1] });
    const colTpl = `minmax(88px, max-content) ${ks.map((x) => (x.gap ? '22px' : 'minmax(34px, 64px)')).join(' ')}`;
    const gapCell = (x, cls) => `<div class="${cls} dp-ggap" title="${x.n} columns not drawn">…</div>`;
    let html = `<div class="dp-ghead dp-gcorner">${escapeHtml(G.corner || '')}</div>${ks.map((x) => (x.gap ? gapCell(x, 'dp-ghead') : `<div class="dp-ghead">${escapeHtml(G.header[x.k])}</div>`)).join('')}`;
    G.rows.forEach((row, ri) => {
      html += `<div class="dp-glabel${hueCls(row.hue)}" data-row="${ri}">${escapeHtml(row.text)}${row.sub ? `<small>${escapeHtml(row.sub)}</small>` : ''}</div>`;
      for (const x of ks) {
        if (x.gap) { html += gapCell(x, 'dp-gcell'); continue; }
        const kk = `${ri},${x.k}`;
        const tags = (G.tags && G.tags[kk]) || [];
        const cls = ['dp-gcell', 'dp-cell', ...(r.frozen ? tags.filter((t) => HELD_TAGS.has(t)) : tags).map((t) => `dp-${t}`), ...(onChain.has(`${ri},${x.k}`) ? ['dp-hl'] : []), ...(hk === kk ? ['dp-hover'] : [])].join(' ');
        html += `<div class="${cls}" data-cell="${kk}"><span class="dp-val">${escapeHtml(row.values[x.k])}</span><span class="dp-sub${hueCls(row.hues[x.k])}">${escapeHtml(row.subs[x.k] || '')}</span></div>`;
      }
    });
    for (const row of f.rows || []) {
      html += `<div class="dp-glabel dp-grow-label" title="${escapeHtml(row.title || row.label)}">${escapeHtml(row.label)}</div>`;
      for (const x of ks) html += x.gap ? gapCell(x, 'dp-rcell') : `<div class="dp-rcell ${((row.tags && row.tags[x.k]) || []).map((t) => `dp-${t}`).join(' ')}">${escapeHtml(row.values[x.k])}</div>`;
    }
    if (gv.grid._html !== html) { gv.grid.innerHTML = html; gv.grid._html = html; }
    gv.grid.style.gridTemplateColumns = colTpl;
    gv.grid.classList.toggle('dp-grid-maze', G.kind === 'maze');
    // Recurrence: live, or the hovered cell's frozen one and its walk back.
    let work = '';
    if (hk != null) {
      const why = G.why && G.why[hk];
      const [hr, hc] = hk.split(',').map(Number);
      work = `${why ? workHtml(why) : `<span class="dp-w-label">${escapeHtml(f.name)}[${hr}][${hc}]</span><span class="dp-w-muted">${escapeHtml(G.rows[hr].values[hc])}</span>`}${chain ? `<span class="dp-w-chain">${escapeHtml(chain.text)}</span>` : ''}`;
    } else if (!r.frozen && f.work) work = workHtml(f.work);
    setHtml(gv.work, work);
    const arrows = chain ? chain.cells.slice(1).map((p, q) => ({ from: chain.cells[q], to: p, label: chain.picks[q], state: 'chain', hue: chain.hues ? chain.hues[q] : null }))
      : route ? route.cells.slice(1).map((p, q) => ({ from: route.cells[q], to: p, label: '', state: 'walk' }))
        : r.frozen ? [] : G.arrows;
    drawGridArrows(gv, arrows, win, animate && hk == null);
    // The bubble over the cell being decided.
    const fl = !r.frozen && hk == null ? G.float : null;
    const cell = fl ? gv.grid.querySelector(`[data-cell="${fl.cell.join(',')}"]`) : null;
    if (!cell) gv.bubble.hidden = true;
    else {
      const b = gv.wrap.getBoundingClientRect(), c = cell.getBoundingClientRect();
      gv.bubble.hidden = false;
      gv.bubble.textContent = fl.text;
      gv.bubble.style.left = `${c.left + c.width / 2 - b.left + gv.wrap.scrollLeft}px`;
      gv.bubble.style.top = `${c.top - b.top - 22}px`;
    }
    return win;
  };
  if (gv.routeStep !== r.step) { gv.routeStep = r.step; gv.routeAt = 0; }
  gv.redraw = draw;
  draw();
  if (!animate) return;
  for (const kk of G.writes || []) flash(gv.grid.querySelector(`[data-cell="${kk}"]`), 'dp-drop');
}
