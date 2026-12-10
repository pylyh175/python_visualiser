/* ═══════════════ Boyer-Moore mode (2026-12-10 Boyer-Moore design) ═══════════════
   What Boyer-Moore draws, from the frames of bmFacts.js. The generic recursion pane
   (recursionPane.js, contract in recursions.js) draws the strip of calls, caption,
   rules and legend; this file draws its stage:
   - while a table is built: the pattern, with frames on the copy or prefix the step
     finds, and the table being filled, the cell written lit (Q7-Q10, Q20);
   - while it searches: the text, the pattern under it at its shift, compared from the
     right, the ghost of where it goes next (Q2, Q3);
   - the shift decision: both rules side by side, the bigger one wins (Q3);
   - the three tables, the cells the decision reads outlined (Q4). */

import { syncCells, placeMarkers, fitCells, gapSpec } from '../kits/pointerKit.js';
import { esc } from '../kits/graphDraw.js';
import * as facts from './bmFacts.js';

const FRAME = { copy: 3, pre: 6 };   // px a frame stands out from its cells

function parts(v) {
  if (v.bmText) return;
  const make = (cls) => { const el = document.createElement('div'); el.className = cls; return el; };
  v.bmOver = make('bm-over');
  v.track.prepend(v.bmOver);
  v.bmText = make('tp-array bm-row bm-trow');
  v.array.before(v.bmText);
  v.array.classList.add('bm-prow');
  v.bmGhost = make('tp-array bm-row bm-grow');
  v.bmAux = make('bm-aux');
  v.bmCard = make('bm-card');
  v.bmTables = make('bm-tables');
  v.markers.after(v.bmGhost, v.bmAux, v.bmCard, v.bmTables);
  for (const k of ['pre', 'copy']) v.bmOver.append(v[`bm_${k}`] = make(`bm-fr bm-fr-${k}`));
}

// The columns that fit: all, else a window round the pattern (search) or k (build).
// shortcut: one window, so a long pattern is cut; draw two bands if long strings matter.
function windowFor(f, fit) {
  const n = f.pat.length, w = Math.max(3, fit - 3);
  if (n + 1 <= fit) return [0, n];
  const lo = f.stage === 'search' ? f.shift : f.k ?? 0;
  const hi = f.stage === 'search' ? Math.max(f.shift + f.run.m, f.ghost === null ? 0 : f.ghost + f.run.m) : lo + 1;
  const s = hi - lo <= w ? lo - Math.floor((w - (hi - lo)) / 2) : lo;
  return [Math.max(0, Math.min(n - w, s)), Math.max(0, Math.min(n - w, s)) + w];
}

const cls = (base, tags) => [base, ...tags.map((t) => `bm-${t}`)].join(' ');
const shown = (c) => (c === ' ' ? '␣' : c);

function rowSpecs(key, label, cells, [s, e], cell) {
  const n = cells.length;
  return [
    { key: 'lab', cls: 'bm-lab', text: label },
    ...(s > 0 ? [gapSpec(`${key}-lo`, s)] : []),
    ...cells.slice(s, e).map(cell),
    ...(e < n ? [gapSpec(`${key}-hi`, n - e)] : []),
  ];
}

const textCell = (c) => ({ key: `t${c.idx}`, idx: c.idx, cls: cls('tp-cell bm-ch', c.tags), text: shown(c.text), title: c.idx < 0 ? '' : `text[${c.idx}]` });
const patCell = (c) => (c.j === null
  // html, not text: syncCells caches html, so a cell that goes blank and back is redrawn.
  ? { key: `p${c.idx}`, idx: c.idx, cls: 'tp-cell bm-ch bm-blank', html: '' }
  : { key: `p${c.idx}`, idx: c.idx, cls: cls('tp-cell bm-ch', c.tags), html: `${esc(shown(c.text))}<i class="bm-j">${c.j ?? c.idx}</i>`, title: `pattern[${c.j ?? c.idx}]` });

function ghostRow(f) {
  const m = f.run.m;
  return f.pat.map((c) => {
    const j = f.ghost === null ? -1 : c.idx - f.ghost;
    return j >= 0 && j < m
      ? { key: `g${c.idx}`, cls: 'tp-cell bm-ch bm-ghost', text: shown(f.run.pat[j]), title: `pattern[${j}] after the shift` }
      : { key: `g${c.idx}`, cls: 'tp-cell bm-ch bm-blank', text: '' };
  });
}

function spanOf(v, a, b) {
  const cells = [...v.array.children].filter((el) => el.dataset.idx != null && +el.dataset.idx >= a && +el.dataset.idx <= b);
  if (!cells.length) return null;
  const last = cells[cells.length - 1];
  return { left: cells[0].offsetLeft, right: last.offsetLeft + last.offsetWidth, top: cells[0].offsetTop, height: cells[0].offsetHeight };
}

function frame(el, span, out, label) {
  el.hidden = !span;
  if (!span) return;
  el.style.cssText = `left:${span.left - out}px;width:${span.right - span.left + 2 * out}px;top:${span.top - out}px;height:${span.height + 2 * out}px`;
  if (el._label !== label) { el.innerHTML = `<span>${esc(label)}</span>`; el._label = label; }
}

/* ---------- the tables ---------- */

const markOf = (f, t, at) => f.marks.filter((x) => x.t === t && (Array.isArray(at) ? x.at[0] === at[0] && (x.at[1] === at[1] || x.at[1] === -1) : x.at === at)).map((x) => `bm-m-${x.how}`).join(' ');
const val = (x) => (x === null || x === undefined ? '—' : String(x));

function arrTable(f, t, name, arr, title) {
  if (!Array.isArray(arr)) return '';
  const head = arr.map((_, i) => `<th>${i}</th>`).join('');
  const body = arr.map((x, i) => `<td class="${markOf(f, t, i)}">${esc(val(x))}</td>`).join('');
  return `<table class="bm-tab" title="${esc(title)}"><tr><th class="bm-tn">${esc(name)}</th>${head}</tr><tr><th class="bm-tn"></th>${body}</tr></table>`;
}

function rTable(f) {
  if (!Array.isArray(f.R)) return '';
  const head = f.cols.map((c) => `<th>${esc(shown(c))}</th>`).join('');
  const rows = f.R.map((row, k) => {
    const rowMark = markOf(f, 'R', [k, -1]).split(' ').filter((c) => c === 'bm-m-row' || c === 'bm-m-from').join(' ');
    const cells = (Array.isArray(row) ? row : []).map((x, c) => `<td class="${f.marks.filter((q) => q.t === 'R' && q.at[0] === k && q.at[1] === c).map((q) => `bm-m-${q.how}`).join(' ')}">${esc(val(x))}</td>`).join('');
    return `<tr class="${rowMark}"><th>k=${k}</th>${cells}</tr>`;
  }).join('');
  return `<table class="bm-tab bm-rtab" title="R[k][c]: the rightmost c left of k, −1 if none"><tr><th class="bm-tn">R</th>${head}</tr>${rows}</table>`;
}

function tablesHtml(f) {
  if (f.stage === 'none') return '';
  const build = f.stage === 'build';
  const parts = [];
  if (!build || f.table === 'R') parts.push(rTable(f));
  if (build && f.table === 'G' && f.Z) parts.push(arrTable(f, 'ZS', 'z_suffix', f.Z, 'z_suffix[p]: how many characters ending at p match the end of the pattern'));
  if (!build || f.table === 'G') parts.push(arrTable(f, 'G', 'gs', f.G, 'gs[j]: p + 1 for the rightmost copy of pattern[j..] whose previous character differs; 0: none'));
  if (build && f.table === 'MP' && f.Z) parts.push(arrTable(f, 'Z', 'Z', f.Z, 'Z[i]: how many characters from i match the start of the pattern'));
  if (!build || f.table === 'MP') parts.push(arrTable(f, 'MP', 'mp', f.MP, 'mp[i]: the longest suffix of pattern[i..] that is also a prefix'));
  const note = f.pane ? '<div class="bm-note">The pane found no builders for these tables: it works them out itself.</div>' : '';
  return note + parts.join('');
}

/* ---------- the shift decision ---------- */

function cardHtml(f) {
  const c = f.card;
  if (!c) return '';
  const m = f.run.m;
  if (c.match) {
    const dec = c.dec ? ` → shift ${c.dec.from} → <b>${c.dec.to}</b>` : '';
    return `<div class="bm-rule bm-win"><b>Match</b><span>m − mp[1] = ${m} − ${c.mp1} = <b>${c.by}</b></span><em>${c.mp1 ? 'the next match may overlap' : 'nothing can overlap'}${dec}</em></div>`;
  }
  const { bc, gs } = c, win = (who) => (c.show === 'win' && (c.win === who || c.win === 'tie') ? ' bm-win' : '');
  const bcWhy = bc.why === 'absent' ? `${esc(`'${bc.c}'`)} not in the pattern: r = −1` : bc.why === 'right' ? `${esc(`'${bc.c}'`)} only right of k: r = −1` : `rightmost ${esc(`'${bc.c}'`)} left of k: r = ${bc.r}`;
  const gsWhy = { copy: `copy ends at ${gs.g - 1}: gs[${c.k + 1}] = ${gs.g}`, empty: `empty: gs[${m}] = ${gs.g}`, prefix: `no copy; prefix of ${gs.mp}: mp[${c.k + 1}] = ${gs.mp}`, full: 'no copy, no prefix', same: 'empty, all equal the last' }[gs.kind];
  const gsShift = gs.kind === 'copy' || gs.kind === 'empty' ? `m − gs = ${m} − ${gs.g}` : `m − mp = ${m} − ${gs.mp}`;
  const row = (cls, name, why, how, shift) => `<div class="bm-rule ${cls}"><b>${name}</b><span>${why}</span><em>${how} = <b>${shift}</b></em></div>`;
  const bcRow = row(`bm-bc${win('bc')}`, 'Bad character', bcWhy, `k − r = ${bc.k} − ${bc.r < 0 ? '(−1)' : bc.r}`, bc.shift);
  const gsRow = c.show === 'bc' ? '<div class="bm-rule bm-wait"><b>Good suffix</b><span>next…</span></div>' : row(`bm-gs${win('gs')}`, 'Good suffix', gsWhy, gsShift, gs.shift);
  const max = c.show === 'win' ? `<div class="bm-max">max(${bc.shift}, ${gs.shift}) = <b>${c.best}</b> · ${c.win === 'tie' ? 'tie' : c.win === 'bc' ? 'bad character wins' : 'good suffix wins'}${c.dec ? ` · shift ${c.dec.from} → <b>${c.dec.to}</b>` : ''}</div>` : '';
  return bcRow + gsRow + max;
}

/* ---------- the stage ---------- */

function draw(v, f, fr) {
  parts(v);
  v.lastFit = fitCells(v);
  const search = f.stage === 'search', win = windowFor(f, v.lastFit);
  v.bmText.hidden = !search;
  v.bmGhost.hidden = !search;
  if (search) {
    syncCells(v.bmText, rowSpecs('t', 'text', f.text, win, textCell));
    syncCells(v.bmGhost, rowSpecs('g', f.ghost === null ? '' : 'next', ghostRow(f), win, (c) => c));
  }
  syncCells(v.array, f.stage === 'none' ? [] : rowSpecs('p', 'pattern', f.pat, win, patCell));
  v.array.hidden = f.stage === 'none';

  for (const kind of ['copy', 'pre']) {
    const x = f.frames.find((y) => y.kind === kind);
    frame(v[`bm_${kind}`], x && spanOf(v, x.a, x.b), FRAME[kind], x ? x.label : '');
  }

  const marks = [];
  if (f.k !== null && f.k !== undefined) marks.push({ name: f.kName || 'k', idx: f.k, role: 'left' });
  if (f.card && !f.card.match && f.card.bc.r >= 0) marks.push({ name: 'r', idx: f.shift + f.card.bc.r, role: 'left' });
  placeMarkers(v, marks, fr.newStep);

  const aux = (f.aux || []).map((row) => `<div class="tp-array bm-row bm-auxrow"><div class="bm-lab">${esc(row.label)}</div>${row.cells.map((c) => `<div class="tp-cell bm-ch bm-zc">${esc(c.text)}</div>`).join('')}</div>`).join('');
  if (v.bmAux._html !== aux) { v.bmAux.innerHTML = aux; v.bmAux._html = aux; }
  const card = cardHtml(f);
  if (v.bmCard._html !== card) { v.bmCard.innerHTML = card; v.bmCard._html = card; }
  v.bmCard.hidden = !card;
  const tables = tablesHtml(f);
  if (v.bmTables._html !== tables) { v.bmTables.innerHTML = tables; v.bmTables._html = tables; }
}

const chip = (text, role) => `<span class="tp-ptr${role ? ` tp-role-text-${role}` : ''}">${esc(text)}</span>`;
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

export default {
  facts,
  cls: 'bm-pane',
  array: 'cells',
  legend: [
    ['bm-sw-ok', 'compare: match'], ['bm-sw-bad', 'compare: mismatch'], ['bm-sw-run', 'good suffix (matched)'],
    ['bm-sw-copy', 'its other copy'], ['bm-sw-pre', 'matched prefix'], ['bm-sw-diff', 'differs'],
    ['bm-sw-bcr', 'bad character: r'], ['bm-sw-ghost', 'where it goes next'], ['bm-sw-skip', 'never compared'], ['bm-sw-hit', 'found'],
  ],
  header: (f) => `<span class="tp-arr">${esc(f.fn)}("${esc(cut(f.run.pat, 12))}", "${esc(cut(f.run.txt, 16))}")</span>${
    f.phase === 'before' || f.run.long ? '' : `${chip(`m = ${f.run.m}`)}${chip(`n = ${f.run.n}`)}`}${
    f.stage === 'search' ? chip(`shift = ${f.shift}`) : ''}${f.stage === 'search' && f.k !== null ? chip(`k = ${f.k - f.shift}`, 'left') : ''}`,
  counters: (f) => [
    `compares <b>${f.compares}</b>`,
    ...(f.naive !== null ? [`naive <b>${f.naive}</b>`] : []),
    ...(f.stage === 'search' ? [`found at <b>${f.hits.length ? f.hits.join(', ') : '—'}</b>`] : []),
  ],
  draw,
};
