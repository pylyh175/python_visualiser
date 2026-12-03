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

import { state } from '../state.js';
import { els } from '../dom.js';
import { escapeHtml } from '../utils.js';
import { hideOutTabsAll } from './shared.js';
import {
  ensureView, showMessage, beginFrame, syncCells, placeMarkers, cellAt, flash,
  ptrChip, setCaption, setLegend, fitCells, gapSpec,
} from './pointerKit.js';

const TONE = { good: 'tp-cap-good', warn: 'tp-cap-warn' };
const HELD_TAGS = new Set(['inf', 'unset', 'final', 'walk']);   // what a held frame still shows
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
  if (r.frozen && f.event === 'done' && r.step < state.idx) cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
  else if (r.frozen) cap = `<span class="tp-cap-muted">⏸ holding step ${r.step + 1}'s table — this step runs outside the DP function</span>`;
  else {
    cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
    if (f.warn) cap += ` <span class="tp-cap-warn">⚠ ${escapeHtml(f.warn)}</span>`;
    if (f.note) cap += ` <span class="tp-cap-muted">✎ ${escapeHtml(f.note)}</span>`;
  }
  if (f.values.some((x) => x.startsWith('… +'))) cap += ' <span class="tp-cap-muted">(the tracer records the first 100 cells)</span>';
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
