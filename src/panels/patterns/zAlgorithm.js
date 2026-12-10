/* ═══════════════ Z-algorithm mode (2026-12-10 Z-algorithm design) ═══════════════
   What the Z-algorithm draws, from the frames of zFacts.js. The generic recursion pane
   (recursionPane.js, contract in recursions.js) draws the strip of calls, caption,
   rules and legend; this file draws its stage:
   - the characters with their index, and the Z row under them (Q2), Z[0] as — (Q11);
     a finished Z value jumps to the step that set it when clicked (Q15);
   - the Z-box as a solid yellow frame round its characters, the prefix it copies as a
     dashed one further out (they overlap where the string is its own copy), k and k' (Q2);
   - a link between the two characters compared, or from Z[k'] to Z[k] for a copy (Q3);
   - the four cases, the current one lit, with how often each ran (Q4);
   - pattern | $ | text for a string with one "$" (Q12). */

import { syncCells, placeMarkers, fitCells, gapSpec } from '../kits/pointerKit.js';
import { esc } from '../kits/graphDraw.js';
import * as facts from './zFacts.js';

const CASE_TEXT = {
  1: 'outside the box: compare',
  '2a': "Z[k'] < remaining: copy",
  '2b': "Z[k'] > remaining: cut at the edge",
  '2c': "Z[k'] = remaining: compare past the edge",
};
const LINK_TOP = 8;                // px from the top of the stage: the compare / copy link
const FRAME = { box: 3, pre: 6 };  // px a frame stands out from its cells (2026-12-10 frames, Q1, Q3)

function viewParts(v) {
  if (v.zRow) return;
  const make = (cls, where) => { const el = document.createElement('div'); el.className = cls; where(el); return el; };
  v.zOver = make('z-over', (el) => v.track.prepend(el));
  v.zRow = make('tp-array z-zrow', (el) => v.array.after(el));
  v.zCases = make('z-cases', (el) => v.markers.after(el));
  v.zNote = make('z-note', (el) => v.array.before(el));
  for (const k of ['pre', 'box']) v.zOver.append(v[`z_${k}`] = make(`z-fr z-fr-${k}`, () => {}));
  v.zOver.append(v.z_link = make('z-br z-br-link', () => {}));
}

// The cells that fit: all, else a window around k (the label takes one).
// shortcut: one window, so a bracket or k' outside it is cut; draw two bands if long
// strings matter.
function windowFor(f, fit) {
  const n = f.chars.length;
  if (n + 1 <= fit) return [0, n];
  const w = Math.max(3, fit - 3), at = f.k ?? 0;
  const s = Math.max(0, Math.min(n - w, at - Math.floor(w / 2)));
  return [s, s + w];
}

const cls = (base, tags) => [base, ...tags.map((t) => `z-${t}`)].join(' ');

function rows(f, [s, e]) {
  const n = f.chars.length;
  const lab = (text) => ({ key: 'lab', cls: 'z-lab', text });
  const ends = (key, list) => [...(s > 0 ? [gapSpec(`${key}-lo`, s)] : []), ...list, ...(e < n ? [gapSpec(`${key}-hi`, n - e)] : [])];
  const chars = f.chars.slice(s, e).map((c) => ({
    key: `c${c.idx}`, idx: c.idx, cls: cls('tp-cell z-ch', c.tags), text: c.text === ' ' ? '␣' : c.text,
    title: f.run.m !== null && c.idx > f.run.m ? `index ${c.idx}, text index ${c.idx - f.run.m - 1}` : `index ${c.idx}`,
  }));
  const zs = f.zs.slice(s, e).map((z) => ({
    key: `z${z.idx}`, cls: cls('tp-cell z-zc', z.tags),
    html: z.step === null ? esc(z.text) : `<span class="z-zv" data-step="${z.step}">${esc(z.text)}</span>`,
    title: z.idx === 0 ? 'Z[0] has no value: the whole string matches itself' : z.step === null ? `Z[${z.idx}]` : `Z[${z.idx}] = ${z.text}: click to see where it was set`,
  }));
  return [[lab(f.name), ...ends('c', chars)], [lab('Z'), ...ends('z', zs)]];
}

// The span of cells a..b that is drawn, in px from the stage's left (clipped to the window).
function spanOf(v, a, b) {
  const cells = [...v.array.children].filter((el) => el.dataset.idx != null && +el.dataset.idx >= a && +el.dataset.idx <= b);
  if (!cells.length) return null;
  const last = cells[cells.length - 1];
  return { left: cells[0].offsetLeft, right: last.offsetLeft + last.offsetWidth, top: cells[0].offsetTop, height: cells[0].offsetHeight };
}

// A frame round the characters of a span, `out` px outside them; its label is a tab on the
// top edge, at the right for the box and the left for the prefix, so the two never meet (Q4).
function frame(el, span, out, label) {
  el.hidden = !span;
  if (!span) return;
  el.style.cssText = `left:${span.left - out}px;width:${span.right - span.left + 2 * out}px;top:${span.top - out}px;height:${span.height + 2 * out}px`;
  if (el._label !== label) { el.innerHTML = `<span>${esc(label)}</span>`; el._label = label; }
}

function bracket(el, span, top, label) {
  el.hidden = !span;
  if (!span) return;
  el.style.cssText = `left:${span.left}px;width:${span.right - span.left}px;top:${top}px`;
  if (el._label !== label) { el.innerHTML = `<span>${esc(label)}</span>`; el._label = label; }
}

function link(v, el, l) {
  const at = (idx) => v.array.querySelector(`:scope > [data-idx="${idx}"]`);
  const a = l && at(l.a), b = l && at(l.b);
  el.hidden = !a || !b;
  if (el.hidden) return;
  const xa = a.offsetLeft + a.offsetWidth / 2, xb = b.offsetLeft + b.offsetWidth / 2;
  el.className = `z-br z-br-link z-link-${l.kind}`;
  bracket(el, { left: Math.min(xa, xb), right: Math.max(xa, xb) }, LINK_TOP, l.label);
}

function draw(v, f, fr) {
  viewParts(v);
  v.lastFit = fitCells(v);
  const win = windowFor(f, v.lastFit);
  const [chars, zs] = rows(f, win);
  syncCells(v.array, chars);
  syncCells(v.zRow, zs);
  v.zNote.hidden = f.chars.length > 0 || f.phase === 'before';
  v.zNote.textContent = f.run.long ? 'Too long to draw.' : 'The string is empty: no cells.';
  if (f.run.long) v.zNote.hidden = false;

  const b = f.box;
  frame(v.z_box, b && spanOf(v, b.l, b.r), FRAME.box, `Z-box [${b && b.l}, ${b && b.r}]`);
  frame(v.z_pre, b && spanOf(v, 0, b.r - b.l), FRAME.pre, `prefix [0, ${b && b.r - b.l}]`);
  link(v, v.z_link, f.link);

  placeMarkers(v, [
    ...(f.k !== null ? [{ name: 'k', idx: f.k, role: 'left' }] : []),
    ...(f.kp !== null ? [{ name: "k'", idx: f.kp, role: 'min' }] : []),
  ], fr.newStep);

  const html = facts.CASES.map((c) => `<span class="z-case${f.now === c ? ' z-case-now' : ''}"><b>Case ${c}</b> ${esc(CASE_TEXT[c])} <i>×${f.tally[c]}</i></span>`).join('');
  if (v.zCases._html !== html) { v.zCases.innerHTML = html; v.zCases._html = html; }
}

const chip = (text, role) => `<span class="tp-ptr${role ? ` tp-role-text-${role}` : ''}">${esc(text)}</span>`;

export default {
  facts,
  cls: 'z-pane',
  array: 'cells',
  legend: [
    ['z-sw-box', 'Z-box'], ['z-sw-pre', 'the prefix it copies'], ['z-sw-run', 'match so far'],
    ['z-sw-ok', 'compare: match'], ['z-sw-bad', 'compare: mismatch'], ['z-sw-copy', "copied from k'"], ['z-sw-hit', 'pattern found'],
  ],
  header: (f) => `<span class="tp-arr">${esc(f.fn)}("${esc(f.run.n > 24 ? `${f.run.str.slice(0, 24)}…` : f.run.str)}")</span>${
    f.run.m !== null ? chip(`m = ${f.run.m}`) : ''}${f.k !== null ? chip(`k = ${f.k}`, 'left') : ''}${f.kp !== null ? chip(`k' = ${f.kp}`, 'min') : ''}${
    f.rem !== null && f.rem !== undefined ? chip(`remaining = ${f.rem}`) : ''}${f.box ? chip(`Z-box [${f.box.l}, ${f.box.r}]`) : f.phase === 'before' ? '' : chip('no Z-box')}`,
  counters: (f) => [
    `compares <b>${f.compares}</b>`,
    ...(f.naive !== null ? [`naive <b>${f.naive}</b>`] : []),
    ...(f.run.m !== null && f.naive !== null ? [`found at <b>${f.hits.length ? f.hits.join(', ') : '—'}</b>`] : []),
  ],
  draw,
};
