/* ═══════════════ Binary search pane (2026-12-08 binary search design) ═══════════════
   Draws the frames of binarySearchFacts.js with the sorting panes' bars:
   - the list as bars and the target as a dashed line at its height: a bar above it
     is too big, one below it too small; what is thrown away keeps that colour and
     fades (Q1);
   - low, mid and high as markers, with an empty slot at either end for a low or
     high that has left the list (Q5);
   - a row per call under the bars, as wide as the range it searches, with what it
     found in the middle and, once it returns, its answer (Q2, Q4);
   - a cell per search (Q8), the three rules (Q6), looks and values left (Q7).
   Click a search or a row to jump to where it starts. */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { ensureView, beginFrame, syncCells, placeMarkers, cellAt, flash, setCaption, setLegend, fitCells, gapSpec, requestRender } from '../kits/pointerKit.js';
import { drawRules, setHtml, esc, pyVal } from '../kits/graphDraw.js';
import { barPxFor, placeGuide, cellSpan } from '../sorting/sortPane.js';
import { scan, analyse, frameAt } from './binarySearchFacts.js';

const TAB = 'binary-search', MODE = 'recursion.binary-search';
const ROW = 20, ROWS = 6;   // a call's row (px), and how many fit before they scroll
const CHAR = 6.7;           // a letter of a row's text (px)
const LEGEND = [
  ['sb-sw-range', 'could be here'], ['sb-sw-key', 'the middle'], ['sb-sw-less', 'too small'],
  ['sb-sw-more', 'too big'], ['sb-sw-out', 'thrown away'], ['sb-sw-done', 'found'],
];
// state of a search → [sign, words]; the looks are Kruskal's strip's.
const SIGN = { now: ['▲', 'searching'], wait: ['', 'not searched yet'], taken: ['✓', 'found'], skip: ['✗', 'not in the list'], bad: ['!', 'wrong answer'] };

let cache = {};
function factsNow() {
  if (cache.steps !== state.steps) cache = { steps: state.steps, F: state.steps.length ? analyse(state.steps, scan(state.runCode)) : null };
  return cache.F;
}
export const binarySearchShown = (mode) => mode === MODE && !!factsNow();

function viewOf(body) {
  const v = ensureView(body, 'bars');
  if (v.calls) return v;
  const add = (cls, before) => { const el = document.createElement('div'); el.className = cls; before.before(el); return el; };
  v.rules = add('rb-rules', v.track);
  v.banner = add('bfs-banner', v.track);
  v.banner.setAttribute('role', 'alert');
  v.searches = add('bsr-searches bfs-queue', v.track);
  v.calls = add('bsr-calls', v.legend);
  // What hangs off the bars' geometry is laid out again when that changes.
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (v.size && v.size !== sizeOf(v)) requestRender(); }).observe(v.track);
  return v;
}
const sizeOf = (v) => `${v.track.clientWidth}x${v.track.clientHeight}`;

const jump = (e) => {
  const el = e.target.closest('[data-step]');
  if (el) document.dispatchEvent(new CustomEvent('viz:goto', { detail: Number(el.dataset.step) }));
};

function header(f) {
  const chip = (m) => `<span class="tp-ptr tp-role-text-${m.role}">${esc(m.name)}=${m.idx}</span>`;
  const items = [`looks <b>${f.looks}</b>`, ...(f.left === null ? [] : [`left to search <b>${f.left}</b> of ${f.S.n}`])];
  return `<span class="tp-arr">${esc(f.name)}[${f.S.n}]</span><span class="tp-ptr">${esc(f.target)} = ${esc(pyVal(f.S.x))}</span>${f.markers.map(chip).join('')}<span class="bst-counters">${items.join('<span class="rt-dot">·</span>')}</span>`;
}

function strip(f) {
  const cells = f.searches.map((s) => {
    const [sign, words] = SIGN[s.state], known = s.state !== 'now' && s.state !== 'wait';
    return `<button type="button" class="bfs-qc kr-cell kr-cell-${s.state}" data-step="${s.step}" title="${esc(`search for ${pyVal(s.x)} in ${s.n} values: ${words} — click to jump to it`)}"><b>${esc(pyVal(s.x))}</b><i>${
      !known ? '…' : s.found ? (Number.isInteger(s.index) ? `at ${s.index}` : 'yes') : 'no'}</i><u>${sign}</u></button>`;
  }).join('');
  return `<div class="bfs-qrow kr-strip"><span class="bfs-qlabel">searches</span><span class="bfs-qcells">${cells}</span></div>`;
}

// The cells that fit: all of them, else a window around the middle of the search.
// shortcut: one window, so a low or high further away has no marker (the header
// still names it); draw a band per marker (pointerBands) if long lists matter.
function windowFor(f, fit) {
  const n = f.S.n;
  if (n <= fit) return [0, n];
  const [a, z] = f.markers.length ? [f.markers[0].idx, f.markers[f.markers.length - 1].idx] : [0, n - 1];
  const s = Math.max(0, Math.min(n - fit, Math.floor((a + z) / 2 - fit / 2)));
  return [s, s + fit];
}

function bars(v, f, barPx, fit) {
  const { arr, n } = f.S, [start, end] = windowFor(f, fit);
  const ghost = (idx) => ({ key: `g${idx < 0 ? 'lo' : 'hi'}`, idx, cls: 'tp-cell sb-bar tp-ghost', html: '', style: 'height: 22px;', title: idx < 0 ? 'before the list' : 'past the end of the list' });
  return [
    start > 0 ? gapSpec('gap-lo', start) : ghost(-1),
    ...arr.slice(start, end).map((x, k) => ({
      key: `c${start + k}`, idx: start + k, cls: ['tp-cell', 'sb-bar', ...(f.tags[start + k] || []).map((t) => `sb-${t}`)].join(' '),
      html: `<span class="tp-val">${esc(pyVal(x))}</span>`, style: `height: ${barPx(x)}px;`,
    })),
    end < n ? gapSpec('gap-hi', n - end) : ghost(n),
  ];
}

// A row per call: a bracket under the bars it searches, the middle marked in it,
// and what came of it: inside the bracket if it fits, else beside it.
function drawCalls(v, f) {
  const W = v.calls.clientWidth, off = v.array.offsetLeft;
  const html = f.rows.map((r, k) => {
    const s = cellSpan(v, Math.min(r.lo, r.hi), Math.max(r.lo, r.hi));
    const text = `${r.text}${r.ret === null ? '' : ` <b>→ ${r.ret}</b>`}`;
    const len = text.replace(/<[^>]+>/g, '').replace(/&\w+;/g, '.').length * CHAR + 10;
    let left = 0, width = 0, range = '';
    if (s) {
      const empty = r.lo > r.hi;
      left = off + (empty ? (s.left + s.right) / 2 - 5 : s.left);
      width = empty ? 10 : s.right - s.left;
      const m = r.kind ? cellAt(v, r.mid) : null;
      range = `<i class="bsr-range${empty ? ' bsr-none' : ''}" style="left:${left}px;width:${width}px"></i>${m ? `<i class="bsr-mid bsr-mid-${r.kind}" style="left:${off + m.offsetLeft}px;width:${m.offsetWidth}px"></i>` : ''}`;
    }
    const at = width >= len ? `left:${left + (width - len) / 2 + 5}px` : W - left - width >= len ? `left:${left + width + 6}px` : `right:${W - left + 6}px`;
    return `<button type="button" class="bsr-row bsr-${r.state}" data-step="${r.step}" style="top:${k * ROW}px" title="call ${k + 1} — click to jump to it">${range}<span class="bsr-text" style="${at}">${text}</span></button>`;
  }).join('');
  if (v.calls._html !== html) { v.calls.innerHTML = html; v.calls._html = html; }
  if (v.callCount !== f.rows.length) { v.callCount = f.rows.length; v.calls.scrollTop = v.calls.scrollHeight; }
}

export function renderBinarySearch() {
  const F = factsNow(), tab = els.tabBinarySearch, body = els.binarySearchBody;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.binarySearchAnnounced && state.idx >= F.first - 1) {
    state.binarySearchAnnounced = true;
    state.outTab = TAB;
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === TAB);
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== TAB;
  if (body.hidden) return;

  const f = frameAt(F, state.idx), v = viewOf(body), fr = beginFrame(v);
  v.calls.onclick = jump;
  v.searches.onclick = jump;
  v.lastFit = fitCells(v);
  v.strip.innerHTML = header(f);
  setCaption(v, f.caption);
  drawRules(v, f.rules, f.banner);
  setHtml(v.searches, strip(f));
  setLegend(v, LEGEND);
  v.calls.style.height = `${Math.min(F.rows, ROWS) * ROW}px`;

  const barPx = barPxFor(v, body, f.S.scale, {}, 0);
  syncCells(v.array, bars(v, f, barPx, v.lastFit - 2));
  placeMarkers(v, f.markers, fr.newStep);
  placeGuide(v, f.S.line !== null ? { value: f.S.line, from: -1, to: f.S.n, label: `${f.target} = ${f.S.x}` } : null, barPx);
  drawCalls(v, f);
  v.size = sizeOf(v);
  if (f.flash !== null && fr.newStep) flash(cellAt(v, f.flash), 'tp-found');
}
