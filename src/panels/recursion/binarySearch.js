/* ═══════════════ Binary search mode (2026-12-08 binary search design) ═══════════════
   What binary search draws in the recursion pane (recursions.js has the contract),
   from the frames of binarySearchFacts.js:
   - the list as bars and the target as a dashed line at its height: a bar above it
     is too big, one below it too small; what is thrown away keeps that colour and
     fades (Q1);
   - low, mid and high as markers, with an empty slot at either end for a low or
     high that has left the list (Q5);
   - each call's row under the bars it searches, its middle marked (Q2, Q4). */

import { syncCells, placeMarkers, cellAt, flash, fitCells, gapSpec } from '../kits/pointerKit.js';
import { esc, pyVal } from '../kits/graphDraw.js';
import { barPxFor, placeGuide, cellSpan } from '../kits/bars.js';
import * as facts from './binarySearchFacts.js';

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

function bars(f, barPx, fit) {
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

function draw(v, f, fr) {
  const { S } = f;
  v.lastFit = fitCells(v);
  const barPx = barPxFor(v, S.scale);
  syncCells(v.array, bars(f, barPx, v.lastFit - 2));
  placeMarkers(v, f.markers, fr.newStep);
  placeGuide(v, S.line !== null ? { value: S.line, from: -1, to: S.n, label: `${f.target} = ${S.x}` } : null, barPx);
  if (f.flash !== null && fr.newStep) flash(cellAt(v, f.flash), 'tp-found');
}

// A bracket under the bars the call searches, or a tick where it has none left.
function rowAt(v, r) {
  const s = cellSpan(v, Math.min(r.lo, r.hi), Math.max(r.lo, r.hi));
  if (!s) return null;
  const off = v.array.offsetLeft, empty = r.lo > r.hi;
  const left = off + (empty ? (s.left + s.right) / 2 - 5 : s.left), width = empty ? 10 : s.right - s.left;
  const m = r.kind ? cellAt(v, r.mid) : null;
  return {
    left, width,
    html: `<i class="bsr-range${empty ? ' bsr-none' : ''}" style="left:${left}px;width:${width}px"></i>${m ? `<i class="bsr-mid bsr-mid-${r.kind}" style="left:${off + m.offsetLeft}px;width:${m.offsetWidth}px"></i>` : ''}`,
  };
}

export default {
  facts,
  cls: 'sort-bars rec-bars',
  array: 'bars',
  legend: [
    ['sb-sw-range', 'could be here'], ['sb-sw-key', 'the middle'], ['sb-sw-less', 'too small'],
    ['sb-sw-more', 'too big'], ['sb-sw-out', 'thrown away'], ['sb-sw-done', 'found'],
  ],
  header: (f) => `<span class="tp-arr">${esc(f.name)}[${f.S.n}]</span><span class="tp-ptr">${esc(f.target)} = ${esc(pyVal(f.S.x))}</span>${
    f.markers.map((m) => `<span class="tp-ptr tp-role-text-${m.role}">${esc(m.name)}=${m.idx}</span>`).join('')}`,
  counters: (f) => [`looks <b>${f.looks}</b>`, ...(f.left === null ? [] : [`left to search <b>${f.left}</b> of ${f.S.n}`])],
  draw,
  rowAt,
};
