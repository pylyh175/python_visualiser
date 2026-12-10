/* ═══════════════ Recursion pane (generic renderer) ═══════════════
   2026-12-08 recursion framework design. Draws any recursion mode registered in
   recursions.js (the contract is there): its tab, the header, caption, rules, the
   strip of cells, the mode's own stage, a row per call, and the legend. Nothing
   here knows a mode. */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { ensureView, beginFrame, setCaption, setLegend, requestRender, showMessage } from '../kits/pointerKit.js';
import { drawRules, setHtml, esc } from '../kits/graphDraw.js';

const ROW = 20, ROWS = 6;   // a call's row (px), and how many fit before they scroll
const CHAR = 6.7;           // a letter of a row's text (px)
const INDENT = 16;          // a level of calls (px)
const SIGN = { now: '▲', wait: '', taken: '✓', skip: '✗', bad: '!' };

// DOM ids (els keys) of a mode's tab button and pane body.
export const recursionIds = (r) => ({ tabEl: `tabRec-${r.tab}`, bodyEl: `recBody-${r.tab}` });

// The facts of the current run, recomputed when a new trace arrives.
let cache = {};
function factsFor(r) {
  if (cache.r !== r || cache.steps !== state.steps) {
    const scan = state.steps.length ? r.facts.scan(state.runCode) : null;
    cache = { r, steps: state.steps, F: scan && r.facts.analyse(state.steps, scan) };
  }
  return cache.F;
}
export const recursionFound = (r) => !!factsFor(r);

function viewOf(body, r) {
  const v = ensureView(body, r.array || 'cells');
  if (v.calls) return v;
  if (!r.array) v.track.replaceChildren();
  const add = (cls, before) => { const el = document.createElement('div'); el.className = cls; before.before(el); return el; };
  v.rules = add('rb-rules', v.track);
  v.banner = add('bfs-banner', v.track);
  v.banner.setAttribute('role', 'alert');
  v.cells = add('bfs-queue', v.track);
  v.calls = add('rec-calls', v.legend);
  body.onclick = (e) => {
    const el = e.target.closest('[data-step]');
    if (el) document.dispatchEvent(new CustomEvent('viz:goto', { detail: Number(el.dataset.step) }));
  };
  // What is measured off the stage is laid out again when its size changes.
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (v.size && v.size !== sizeOf(v)) requestRender(); }).observe(v.track);
  return v;
}
const sizeOf = (v) => `${v.track.clientWidth}x${v.track.clientHeight}`;

const stripHtml = (s) => `<div class="bfs-qrow kr-strip"><span class="bfs-qlabel">${esc(s.label)}</span><span class="bfs-qcells">${
  s.cells.map((c) => `<button type="button" class="bfs-qc kr-cell kr-cell-${c.state}" data-step="${c.step}" title="${esc(`${c.title} — click to jump to it`)}"><b>${esc(c.text)}</b><i>${esc(c.sub)}</i><u>${SIGN[c.state]}</u></button>`).join('')}</span></div>`;

// A row per call; its text goes inside the mode's place for it if it fits, else on the
// side with room.
function drawRows(v, r, rows) {
  const W = v.calls.clientWidth;
  const html = rows.map((row, k) => {
    const text = `${row.text}${row.ret === null ? '' : ` <b>→ ${row.ret}</b>`}`;
    const len = text.replace(/<[^>]+>/g, '').replace(/&\w+;/g, '.').length * CHAR + 10;
    const { left, width, html: place } = (r.rowAt && r.rowAt(v, row)) || { left: Math.min((row.depth || 0) * INDENT, W / 2), width: 0, html: '' };
    const at = width >= len ? `left:${left + (width - len) / 2 + 5}px` : W - left - width >= len || W - left - width > left ? `left:${left + width + 6}px` : `right:${W - left + 6}px`;
    return `<button type="button" class="rec-row rec-${row.state}" data-step="${row.step}" style="top:${k * ROW}px" title="call ${k + 1} — click to jump to it">${place}<span class="rec-text" style="${at}">${text}</span></button>`;
  }).join('');
  setHtml(v.calls, html);
  if (v.callCount !== rows.length) { v.callCount = rows.length; v.calls.scrollTop = v.calls.scrollHeight; }
}

export function renderRecursionPane(r) {
  const F = factsFor(r);
  const { tabEl, bodyEl } = recursionIds(r);
  const tab = els[tabEl], body = els[bodyEl];
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  tab.hidden = false;
  if (!state.userTab && !state.recursionAnnounced && F && state.idx >= F.first - 1) {
    state.recursionAnnounced = true;
    state.outTab = r.tab;
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  tab.classList.toggle('active', state.outTab === r.tab);
  els.output.hidden = state.outTab !== 'out';
  body.hidden = state.outTab !== r.tab;
  if (body.hidden) return;
  // Only a pane matched by mode id alone gets here without facts (the Z-algorithm's).
  if (!F) { showMessage(body, r.facts.NEEDS, 'Use Prev/Next to navigate.'); return; }

  const f = r.facts.frameAt(F, state.idx), v = viewOf(body, r), fr = beginFrame(v);
  v.strip.innerHTML = `${r.header(f)}<span class="bst-counters">${r.counters(f).join('<span class="rt-dot">·</span>')}</span>`;
  setCaption(v, f.caption);
  drawRules(v, f.rules, f.banner);
  setHtml(v.cells, f.strip ? stripHtml(f.strip) : '');
  setLegend(v, r.legend);
  // Room for all the rows there will be, so that the stage keeps its size.
  v.calls.style.height = `${Math.min(F.rows, ROWS) * ROW}px`;
  r.draw(v, f, fr);
  drawRows(v, r, f.rows || []);
  v.size = sizeOf(v);
}
