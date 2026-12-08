/* ═══════════════ Sorting pane (generic renderer) ═══════════════
   2026-12-02 sorting framework design. Draws any sort registered in sorts.js
   from its facts module's frames (contract in sortFacts.js), with the pointer
   kit's DOM layer: Container-style bars (one per value, value on top, index
   below), any number of markers, tag colours (.sb-<tag>), a header strip of
   marker chips + badges, the caption, optional extra rows, and the step's
   animations — moves slide bars from their old slot (a swap is two moves, a
   shift one), writes drop in, flashes play — a float (a value held outside
   the array) hovering over its slot, a guide line at a value's height, a lane
   of value boxes aligned under the bars (a buffer), values flying between
   bars and lane boxes, a range tree under it all, or a heap: the array drawn
   again as a binary tree whose values glide when swapped, with a divider
   between the heap and the sorted tail, or a ladder: the list after every
   pass stacked under the bars with each item's path from row to row, and one
   digit underlined in every bar. Nothing here knows an algorithm. */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml, fmtValue } from '../../utils.js';
import { hideOutTabsAll } from '../kits/shared.js';
import {
  ensureView, showMessage, beginFrame, syncCells, placeMarkers, cellAt, flash,
  ptrChip, setCaption, setLegend, fitCells, gapSpec,
} from '../kits/pointerKit.js';

const TONE = { good: 'tp-cap-good', warn: 'tp-cap-warn' };
const HELD_TAGS = new Set(['done', 'sorted', 'range', 'out']);   // what a held frame still shows
const TOP_BOTTOM_BANDS = 42;   // value label above + index label below (container CSS)
const PROVISIONAL_AREA = 180;  // a hidden pane has no height yet
const MIN_BAR = 6;
const LIFT = 28;               // how high a float hovers over its slot (px)

// DOM ids (els keys) of a sort's tab button and pane body.
export const sortIds = (s) => ({ tabEl: `tabSort-${s.tab}`, bodyEl: `sortBody-${s.tab}` });

// Scan + frames for the current run, recomputed when a new trace arrives.
const memo = new Map();
function framesFor(s) {
  let m = memo.get(s);
  if (!m || m.steps !== state.steps || m.code !== state.runCode) {
    const scan = s.facts.scan(state.runCode);
    const frames = scan ? s.facts.analyse(state.steps, scan) : [];
    // A sort that lifts values out (float) keeps headroom above the bars all run long.
    m = { steps: state.steps, code: state.runCode, scan, frames, lift: frames.some((f) => f && f.float) ? LIFT : 0 };
    memo.set(s, m);
  }
  return m;
}

// The step's own frame, else the nearest earlier one (held), else the nearest later one.
function resolve(frames, idx) {
  if (frames[idx]) return { f: frames[idx], step: idx, frozen: false };
  for (let k = idx - 1; k >= 0; k--) if (frames[k]) return { f: frames[k], step: k, frozen: true };
  for (let k = idx + 1; k < frames.length; k++) if (frames[k]) return { f: frames[k], step: k, frozen: true };
  return null;
}

// One-time engage per run: jump to the first step with a frame and open the tab.
export function engageSortPane(s) {
  if (!state.steps.length || state.userTab || state.sortAnnounced) return;
  const { frames } = framesFor(s);
  const at = frames[state.idx] ? state.idx : frames.findIndex(Boolean);
  if (at < 0) return;
  state.idx = at;
  state.sortAnnounced = true;
  state.outTab = s.tab;
}

// Cells that fit: all of them, else a window around the markers.
// shortcut: one window from the leftmost marker; markers further apart than the pane is wide fall off — add per-marker bands (pointerBands) if a sort needs it.
function windowFor(n, markers, fit) {
  if (n <= fit) return [0, n];
  const idx = markers.length ? markers.map((m) => m.idx) : [0];
  const s = Math.max(0, Math.min(Math.min(...idx) - 1, n - fit));
  return [s, s + fit];
}

// Bar height = value, scaled min..max so zero and negatives still draw; the
// tallest bar fills the pane. Called after the text rows are filled. A float's
// value joins the scale: while it is out, arr holds a stale copy instead.
export function barPxFor(v, body, arr, f, lift) {
  const area = (!body.hidden && v.array.clientHeight > 0
    ? Math.max(60, v.array.clientHeight - TOP_BOTTOM_BANDS) : PROVISIONAL_AREA) - lift;
  const nums = [...arr, ...(f.float ? [f.float.value] : [])].filter((x) => typeof x === 'number');
  const lo = Math.min(...nums), hi = Math.max(...nums);
  return (x) => (typeof x !== 'number' ? MIN_BAR
    : hi === lo ? area : Math.round(MIN_BAR + ((area - MIN_BAR) * (x - lo)) / (hi - lo)));
}

const tagCls = (list) => (list || []).map((t) => `sb-${t}`);

// Extra arrays under the bars (counts, buckets …); heads / subs label each
// cell above / below (the value a counter counts, its index).
export function rowsHtml(rows) {
  return (rows || []).map((r) => `<div class="sb-row${r.heads || r.subs ? ' sb-row-cols' : ''}"><span class="sb-row-label">${escapeHtml(r.label)}</span>${
    r.values.map((x, k) => {
      const chip = `<span class="tp-cell sb-chip ${tagCls(r.tags && r.tags[k]).join(' ')}" data-idx="${k}">${escapeHtml(fmtValue(x))}</span>`;
      if (!r.heads && !r.subs) return chip;
      return `<span class="sb-col">${r.heads ? `<span class="sb-head">${escapeHtml(r.heads[k])}</span>` : ''}${chip}${r.subs ? `<span class="sb-sub">${escapeHtml(r.subs[k])}</span>` : ''}</span>`;
    }).join('')
  }</div>`).join('');
}

// Moves: each bar slides in from its old slot; the first lifted moves arc over the rest.
function slideMoves(v, moves, ms) {
  const opts = { duration: Math.round(ms * 1.5), easing: 'ease-in-out' };
  for (const m of moves) {
    const to = cellAt(v, m.to), from = cellAt(v, m.from);
    if (!to || !from || typeof to.animate !== 'function') continue;
    const dx = from.getBoundingClientRect().left - to.getBoundingClientRect().left;
    v.flights.push(to.animate(m.lift
      ? [{ transform: `translateX(${dx}px)` }, { transform: `translate(${dx / 2}px, -14px)`, offset: 0.5 }, { transform: 'none' }]
      : [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], opts));
  }
}

// The float: one persistent bar hovering LIFT px over its slot, so it glides
// (CSS transition on left / bottom) as the slot moves.
function placeFloat(v, fl, barPx) {
  let el = v.array.querySelector(':scope > .sb-float');
  if (!el) {
    el = document.createElement('div');
    el.className = 'sb-float';
    el.innerHTML = '<span class="tp-val"></span>';
    el.hidden = true;
    v.array.appendChild(el);
  }
  const cell = fl ? cellAt(v, fl.idx) : null;
  if (!cell) { el.hidden = true; return; }
  const appear = el.hidden;
  el.hidden = false;
  el.firstChild.textContent = fmtValue(fl.value);
  if (appear) el.style.transition = 'none';
  el.style.left = `${cell.offsetLeft}px`;
  el.style.width = `${cell.offsetWidth}px`;
  el.style.height = `${barPx(fl.value)}px`;
  el.style.bottom = `${v.array.clientHeight - cell.offsetTop - cell.offsetHeight + LIFT}px`;
  if (appear) { void el.offsetWidth; el.style.transition = ''; }
}

// The visible cells of from..to (the window may hide some): first, last, x span.
export function cellSpan(v, from, to) {
  let a = null, b = null;
  for (let k = from; k <= to; k++) { const c = cellAt(v, k); if (c) { a = a || c; b = c; } }
  return a && { a, left: a.offsetLeft, right: b.offsetLeft + b.offsetWidth };
}

// The guide: a dashed line at the height `value` would have, across from..to.
export function placeGuide(v, g, barPx) {
  let el = v.array.querySelector(':scope > .sb-guide');
  if (!el) {
    el = document.createElement('div');
    el.className = 'sb-guide';
    el.innerHTML = '<span class="sb-guide-label"></span>';
    v.array.appendChild(el);
  }
  const span = g ? cellSpan(v, g.from, g.to) : null;
  if (!span) { el.hidden = true; return; }
  el.hidden = false;
  el.firstChild.textContent = g.label;
  el.style.left = `${span.left}px`;
  el.style.width = `${span.right - span.left}px`;
  el.style.bottom = `${v.array.clientHeight - span.a.offsetTop - span.a.offsetHeight + barPx(g.value)}px`;
}

// The range tree: one row per depth, each node a bracket under the bars it
// covers (x measured from the bar cells), an empty range a tick between two.
const TREE_ROW = 22;
function drawTree(v, body, tree) {
  let el = body.querySelector(':scope > .sb-tree');
  if (!tree || !tree.length) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement('div'); el.className = 'sb-tree'; (body.querySelector(':scope > .sb-lane') || v.track).after(el); }
  el.hidden = false;
  const x0 = el.getBoundingClientRect().left;
  const rect = (k) => { const c = cellAt(v, k); return c && c.getBoundingClientRect(); };
  const rows = Math.max(...tree.map((t) => t.depth)) + 1;
  let html = '';
  for (const t of tree) {
    let left, width, label;
    if (t.lo > t.hi) {
      const r = rect(t.lo), l = rect(t.hi);
      if (!r && !l) continue;
      width = t.label != null ? 52 : 10;
      left = (r ? r.left - 3 : l.right + 3) - x0 - width / 2;
      label = t.label != null ? t.label : '∅';
    } else {
      let a = null, b = null;
      for (let k = t.lo; k <= t.hi; k++) { const r = rect(k); if (r) { a = a || r; b = r; } }
      if (!a) continue;
      left = a.left - x0;
      width = b.right - a.left;
      label = t.label != null ? t.label : t.lo === t.hi ? `${t.lo}` : `${t.lo}–${t.hi}`;
    }
    const p = t.pivot != null ? rect(t.pivot) : null;
    const piv = p ? `<i class="sb-tpiv" style="left:${Math.round(p.left - x0 - left)}px;width:${Math.round(p.width)}px"></i>` : '';
    html += `<div class="sb-tnode sb-t-${t.state}${t.lo > t.hi ? ' sb-t-empty' : ''}" style="left:${Math.round(left)}px;width:${Math.round(width)}px;top:${t.depth * TREE_ROW}px"${
      t.title ? ` title="${escapeHtml(t.title)}"` : ''}>${piv}<span>${escapeHtml(label)}</span></div>`;
  }
  el.style.height = `${rows * TREE_ROW}px`;
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
}

// The heap tree: the array again as a binary tree under the bars (node k's
// children are 2k+1 and 2k+2), slots by index as in bheap.js. Each value is
// one SVG group keyed by its identity, so a swap glides along the edge (CSS
// transition on transform, .bh-node). Nodes from heap.size on are the sorted
// tail: faded, no edge to their parent. heap.path's edges are highlighted.
const SVGNS = 'http://www.w3.org/2000/svg';
const HR = 13, HLEVEL = 38, HTOP = 17;
const levelOf = (k) => (k <= 0 ? 0 : Math.floor(Math.log2(k + 1)));
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, x] of Object.entries(attrs)) el.setAttribute(k, x);
  return el;
}
function drawHeap(v, body, f, frozen, ms) {
  let el = body.querySelector(':scope > .sb-htree');
  const h = f.heap;
  if (!h) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement('div');
    el.className = 'sb-htree';
    (body.querySelector(':scope > .sb-lane') || v.track).after(el);
    el.svg = svgEl('svg');
    el.gEdge = svgEl('g');
    el.gTok = svgEl('g');
    el.gName = svgEl('g');
    el.svg.append(el.gEdge, el.gTok, el.gName);
    el.appendChild(el.svg);
    el.toks = new Map();
  }
  el.hidden = false;
  if (el.steps !== state.steps) { el.gTok.innerHTML = ''; el.toks.clear(); el.steps = state.steps; }
  el.style.setProperty('--tp-anim', `${ms}ms`);
  const n = f.arr.length;
  const W = Math.max(el.clientWidth, 200), H = HTOP + levelOf(Math.max(n - 1, 0)) * HLEVEL + HR + 24;
  el.style.height = `${H}px`;
  el.svg.setAttribute('width', W);
  el.svg.setAttribute('height', H);
  el.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const pos = (k) => { const d = levelOf(k), w = W / 2 ** d; return { x: (k - (2 ** d - 1) + 0.5) * w, y: HTOP + d * HLEVEL }; };
  const onPath = new Set(h.path.slice(1));
  let edges = '';
  for (let k = 0; k < n; k++) {
    const c = pos(k);
    if (k > 0 && k < h.size) {
      const p = pos((k - 1) >> 1);
      edges += `<path class="bh-edge${onPath.has(k) ? ' bh-edge-cmp' : ''}" d="M ${p.x} ${p.y + HR} L ${c.x} ${c.y - HR}"/>`;
    }
    edges += `<text class="bh-idx" x="${c.x + HR + 2}" y="${c.y - HR + 4}">${k}</text>`;
  }
  if (el.gEdge._html !== edges) { el.gEdge.innerHTML = edges; el.gEdge._html = edges; }
  const seen = new Set();
  for (let k = 0; k < n; k++) {
    const key = String(h.ids[k]), p = pos(k);
    seen.add(key);
    let g = el.toks.get(key);
    if (!g) {
      g = svgEl('g');
      g.append(svgEl('circle', { class: 'bh-circle', r: HR }), svgEl('text', { class: 'bh-val', y: 4.5, 'text-anchor': 'middle' }));
      el.gTok.appendChild(g);
      el.toks.set(key, g);
      g.style.transition = 'none';
      g.style.transform = `translate(${p.x}px, ${p.y}px)`;
      void g.getBoundingClientRect();
      g.style.transition = '';
    }
    const tags = ((f.tags && f.tags[k]) || []).filter((t) => !frozen || HELD_TAGS.has(t));
    g.setAttribute('class', ['bh-node', 'sb-hn', ...tagCls(tags), ...(k >= h.size ? ['sb-hn-cut'] : [])].join(' '));
    g.lastChild.textContent = f.labels && f.labels[k] != null ? f.labels[k] : fmtValue(f.arr[k]);
    g.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
  for (const [key, g] of el.toks) if (!seen.has(key)) { g.remove(); el.toks.delete(key); }
  // The markers' names under their nodes.
  const rows = new Map();
  let names = '';
  for (const m of frozen ? [] : f.markers || []) {
    const p = pos(m.idx), r = rows.get(m.idx) || 0;
    rows.set(m.idx, r + 1);
    names += `<text class="bst-tag bh-ttag" x="${p.x}" y="${p.y + HR + 11 + r * 10}" text-anchor="middle">${escapeHtml(m.name)}</text>`;
  }
  el.gName.innerHTML = names;
}

// The heap / sorted divider: a dashed line between bar size - 1 and bar size.
function placeDivider(v, h) {
  let el = v.array.querySelector(':scope > .sb-divider');
  if (!el) {
    el = document.createElement('div');
    el.className = 'sb-divider';
    el.innerHTML = '<span class="sb-divider-label">heap │ sorted</span>';
    v.array.appendChild(el);
  }
  const c = h && h.size > 0 ? cellAt(v, h.size) : null;
  if (!c) { el.hidden = true; return; }
  el.hidden = false;
  el.style.left = `${c.offsetLeft - 3}px`;
}

// The lane: one value box under each bar offset + k (a buffer such as merge
// sort's temp), labelled at the left; boxes outside the bar window are skipped.
function drawLane(v, body, lane, frozen) {
  let el = body.querySelector(':scope > .sb-lane');
  if (!lane) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement('div'); el.className = 'sb-lane'; v.track.after(el); }
  el.hidden = false;
  const x0 = el.getBoundingClientRect().left;
  let html = `<span class="sb-lane-label">${escapeHtml(lane.label)}</span>`;
  lane.values.forEach((x, k) => {
    const c = cellAt(v, lane.offset + k);
    if (!c) return;
    const r = c.getBoundingClientRect();
    const tags = ((lane.tags && lane.tags[k]) || []).filter((t) => !frozen || HELD_TAGS.has(t));
    const text = lane.labels && lane.labels[k] != null ? lane.labels[k] : x == null ? '·' : fmtValue(x);
    html += `<span class="sb-lcell${x == null ? ' sb-lnone' : ''} ${tagCls(tags).join(' ')}" data-lane="${k}" style="left:${Math.round(r.left - x0)}px;width:${Math.round(r.width)}px">${escapeHtml(text)}</span>`;
  });
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
}

// A bar's text; frame.digit underlines the digit at that place (radix sort).
function valHtml(f, k) {
  const x = f.arr[k];
  const text = f.labels && f.labels[k] != null ? f.labels[k] : fmtValue(x);
  const num = String(Math.abs(x)), from = text.indexOf(num);
  const at = from + num.length - 1 - f.digit;
  if (f.digit == null || !Number.isInteger(x) || from < 0 || at < from) return escapeHtml(text);
  return `${escapeHtml(text.slice(0, at))}<u class="sb-dig">${escapeHtml(text[at])}</u>${escapeHtml(text.slice(at + 1))}`;
}

// The pass ladder (radix sort): the list after every pass, one row each,
// cell k under bar k. Numbers are padded to ladder.width digits (padding
// faded); row r is sorted by its r lowest digits (teal); the digit being
// sorted now is amber in the last row. A line joins each item to its place in
// the next row; active / tied items' paths are lit, and hovering a number
// lights its whole path.
const LROW = 22, LGAP = 16;
function ladderDigits(x, width, sortedBy, place) {
  if (!Number.isInteger(x) || x < 0) return escapeHtml(fmtValue(x));
  const s = String(x), pad = s.padStart(width, '0');
  return [...pad].map((ch, j) => {
    const q = pad.length - 1 - j, cls = [];
    if (q >= s.length) cls.push('sb-dz');
    if (q === place) cls.push('sb-dcur');
    else if (q < sortedBy) cls.push('sb-dsorted');
    return cls.length ? `<b class="${cls.join(' ')}">${ch}</b>` : ch;
  }).join('');
}
function hoverLadder(el, id) {
  el.hoverId = id;
  for (const x of el.querySelectorAll('[data-id]')) x.classList.toggle('sb-lad-hover', id != null && x.dataset.id === id);
}
function drawLadder(v, body, lad) {
  let el = body.querySelector(':scope > .sb-ladder');
  if (!lad) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement('div');
    el.className = 'sb-ladder';
    el.innerHTML = '<div class="sb-lad-inner"></div>';
    v.legend.before(el);
    el.addEventListener('mouseover', (e) => { const c = e.target.closest('[data-id]'); hoverLadder(el, c ? c.dataset.id : null); });
    el.addEventListener('mouseleave', () => hoverLadder(el, null));
  }
  el.hidden = false;
  const inner = el.firstChild;
  const x0 = inner.getBoundingClientRect().left;
  const at = (k) => { const c = cellAt(v, k); if (!c) return null; const r = c.getBoundingClientRect(); return { left: r.left - x0, width: r.width }; };
  const rows = lad.rows, H = rows.length * LROW + (rows.length - 1) * LGAP;
  const on = new Set(lad.active.map(String)), tie = new Set(lad.ties.map(String));
  const cls = (id) => (on.has(id) ? ' sb-lad-on' : tie.has(id) ? ' sb-lad-tie' : '');
  let cells = '', lines = '';
  rows.forEach((r, ri) => {
    const top = ri * (LROW + LGAP);
    cells += `<span class="sb-lad-label" style="top:${top}px">${escapeHtml(r.label)}</span>`;
    r.values.forEach((x, k) => {
      const c = at(k);
      if (!c) return;
      const id = String(r.ids[k]);
      const digits = ladderDigits(x, lad.width, ri, ri === rows.length - 1 ? lad.place : null);
      cells += `<span class="sb-lcell sb-lad-cell${cls(id)}" data-id="${id}" style="left:${Math.round(c.left)}px;top:${top}px;width:${Math.round(c.width)}px">${digits}${escapeHtml((lad.sup && lad.sup[id]) || '')}</span>`;
      if (ri === rows.length - 1) return;
      const k2 = rows[ri + 1].ids.indexOf(r.ids[k]), c2 = at(k2);
      if (!c2) return;
      const xa = c.left + c.width / 2, xb = c2.left + c2.width / 2, ya = top + LROW, yb = top + LROW + LGAP;
      lines += `<path class="sb-lp${cls(id)}" data-id="${id}" d="M ${xa} ${ya} C ${xa} ${ya + LGAP / 2}, ${xb} ${yb - LGAP / 2}, ${xb} ${yb}"/>`;
    });
  });
  const html = `<svg class="sb-lad-svg" width="${Math.round(inner.clientWidth)}" height="${H}">${lines}</svg>${cells}`;
  inner.style.height = `${H}px`;
  if (inner._html !== html) {
    inner.innerHTML = html;
    inner._html = html;
    hoverLadder(el, el.hoverId);
  }
  // A new row (a pass finished): keep it in view.
  if (el.rowsShown !== rows.length) { el.rowsShown = rows.length; el.scrollTop = el.scrollHeight; }
}

// Flights: a ghost of the value travels from a bar to a lane box or back.
function flyValues(v, body, flights, ms) {
  const rectOf = (e) => {
    const c = e.bar != null ? cellAt(v, e.bar)
      : e.row != null ? body.querySelector(`:scope > .sb-rows > .sb-row:nth-child(${e.row + 1}) .sb-chip[data-idx="${e.k}"]`)
        : body.querySelector(`:scope > .sb-lane > [data-lane="${e.lane}"]`);
    return c && c.getBoundingClientRect();
  };
  for (const x of flights) {
    const a = rectOf(x.from), b = rectOf(x.to);
    if (!a || !b || typeof document.body.animate !== 'function') continue;
    const g = document.createElement('div');
    g.className = 'sb-ghost';
    g.textContent = x.value;
    // From a bar's top (its value label) or a lane box's middle.
    const at = (rc, e) => ({ x: rc.left + rc.width / 2, y: e.bar != null ? rc.top + 8 : rc.top + rc.height / 2 });   // a bar's value label, else the box's middle
    const p = at(a, x.from), q = at(b, x.to);
    g.style.left = `${p.x}px`;
    g.style.top = `${p.y}px`;
    document.body.appendChild(g);
    const anim = g.animate([
      { transform: 'translate(-50%, -50%)' },
      { transform: `translate(calc(${q.x - p.x}px - 50%), calc(${q.y - p.y}px - 50%))` },
    ], { duration: Math.round(ms * 1.6), easing: 'ease-in-out' });
    const gone = () => g.remove();
    anim.onfinish = gone;
    anim.oncancel = gone;
    v.flights.push(anim);
  }
}

function caption(v, f, r) {
  let cap;
  // After the sort returned, the held frame's verdict is still the news.
  if (r.frozen && f.event === 'done' && r.step < state.idx) cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
  else if (r.frozen) cap = `<span class="tp-cap-muted">⏸ holding step ${r.step + 1}'s array — this step runs outside the sorting loop</span>`;
  else {
    cap = `<span class="${TONE[f.tone] || ''}">${escapeHtml(f.caption)}</span>`;
    if (f.warn) cap += ` <span class="tp-cap-warn">⚠ ${escapeHtml(f.warn)}</span>`;
  }
  setCaption(v, cap);
}

export function renderSortPane(s) {
  const { tabEl, bodyEl } = sortIds(s);
  const body = els[bodyEl];
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els[tabEl].hidden = false;
  // Visibility first so the persistent view can measure its bars.
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== s.tab;
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }

  const { scan, frames, lift } = framesFor(s);
  const r = resolve(frames, state.idx);
  if (!r) {
    state.lastValidFrame = -1;
    showMessage(body, s.facts.NEEDS, 'Use Prev/Next to navigate.');
    return;
  }
  state.lastValidFrame = r.step;
  const f = r.f, arr = f.arr, n = arr.length, markers = f.markers || [];
  const v = ensureView(body, 'bars');
  const fr = beginFrame(v);
  const animate = fr.newStep && !r.frozen;
  const travel = fr.forward && !r.frozen && fr.ms > 0;
  const fit = fitCells(v);
  v.lastFit = fit;

  v.strip.innerHTML = `<span class="tp-arr">${escapeHtml(f.name)}[${n}]</span>${
    markers.map((m) => ptrChip(m.name, m.idx, escapeHtml(fmtValue(arr[m.idx])), m.role)).join('')}${
    (f.badges || []).map((b) => `<span class="tp-badge${b.tone ? ` tp-badge-${b.tone}` : ''}"${b.title ? ` title="${escapeHtml(b.title)}"` : ''}>${escapeHtml(b.text)}</span>`).join('')}`;
  caption(v, f, r);
  setLegend(v, s.facts.legend(scan).map(([tag, text]) => [`sb-sw-${tag}`, text]));
  let rowsEl = body.querySelector(':scope > .sb-rows');
  if (!rowsEl) { rowsEl = document.createElement('div'); rowsEl.className = 'sb-rows'; v.legend.before(rowsEl); }
  const rh = rowsHtml(f.rows);
  if (rowsEl._html !== rh) { rowsEl.innerHTML = rh; rowsEl._html = rh; }
  // A row wider than the pane scrolls: keep its active cell in view.
  for (const row of rowsEl.children) {
    const hot = row.querySelector('.sb-chip.sb-hit');
    if (hot && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, hot.parentElement.offsetLeft - row.clientWidth / 2);
  }

  // Bars: sized after the text above and below them is in place.
  const [start, end] = windowFor(n, markers, fit);
  const moving = new Set(travel ? (f.moves || []).map((m) => m.to) : []);
  let barPx = barPxFor(v, body, arr, f, lift);
  const areaH = v.array.clientHeight;
  const specs = [];
  if (start > 0) specs.push(gapSpec('gap-lo', start));
  for (let k = start; k < end; k++) {
    const tags = (f.tags && f.tags[k]) || [];
    specs.push({
      key: `c${k}`, idx: k,
      cls: ['tp-cell', 'sb-bar', ...tagCls(r.frozen ? tags.filter((t) => HELD_TAGS.has(t)) : tags), ...(moving.has(k) ? ['sb-moving'] : [])].join(' '),
      html: `<span class="tp-val">${valHtml(f, k)}</span>`,
      style: `height: ${barPx(arr[k])}px;`,
    });
  }
  if (end < n) specs.push(gapSpec('gap-hi', n - end));
  syncCells(v.array, specs);
  placeMarkers(v, markers, animate);
  placeFloat(v, r.frozen ? null : f.float, barPx);
  // Guide and tree hang off the bars' geometry: lay them out again on resize.
  v.extras = () => {
    placeGuide(v, r.frozen ? null : f.guide, barPx);
    placeDivider(v, f.heap);
    drawLane(v, body, f.lane, r.frozen);
    drawHeap(v, body, f, r.frozen, fr.ms);
    drawTree(v, body, f.tree);
    drawLadder(v, body, f.ladder);
  };
  v.extras();
  // A lane / tree that just appeared (counting sort's output row) took room from
  // the bars: size them again for the height left, then re-place what hangs off them.
  if (v.array.clientHeight !== areaH) {
    barPx = barPxFor(v, body, arr, f, lift);
    for (const sp of specs) if (sp.idx != null) sp.style = `height: ${barPx(arr[sp.idx])}px;`;
    syncCells(v.array, specs);
    placeFloat(v, r.frozen ? null : f.float, barPx);
    v.extras();
  }
  if (!v.extrasRo && typeof ResizeObserver !== 'undefined') {
    v.extrasRo = new ResizeObserver(() => v.extras && v.extras());
    v.extrasRo.observe(v.track);
  }

  if (r.frozen) return;
  if (travel) { slideMoves(v, f.moves || [], fr.ms); flyValues(v, body, f.flights || [], fr.ms); }
  else if (animate) for (const m of f.moves || []) flash(cellAt(v, m.to), 'tp-swap');
  if (!animate) return;
  for (const k of f.writes || []) flash(cellAt(v, k), 'sb-drop');
  for (const x of f.flashes || []) flash(cellAt(v, x.idx), x.cls);
}
