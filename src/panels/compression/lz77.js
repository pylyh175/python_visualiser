/* ═══════════════ LZ77 mode (2026-12-11 LZ77 design) ═══════════════
   What LZ77 draws, from the frames of lz77Facts.js. The generic recursion pane
   (recursionPane.js, contract in recursions.js) draws the strip of texts, caption, rules
   and legend; this file draws its stage (Q8):
   - on top, the two stages of a text, to jump to, and the tuple in hand;
   - on the left, the text in boxes. While it is encoded, the two parts of the window
     slide along it, and under it there is a row for each offset that is tried (Q1, Q2).
     While it is decoded, arcs show where each character is copied from (Q3);
   - on the right, the table of tuples and the three sizes (Q4).
   Blue is the search window and an offset, green a match and a length, yellow the next
   character, everywhere (Q9). */

import { esc, setHtml } from '../kits/graphDraw.js';
import { make, fitStage, tabsHtml, keepInView, ROW } from './stageKit.js';
import * as facts from './lz77Facts.js';

// The sizes that style.css matches (px): the line on top, the bars.
const HEAD = 56, BARS = 124;
// The picture: the room left and right of the text, the top of its boxes, of what is
// under them, a row of the search, the arcs, a box of a row.
const LEFT = 64, SIDE = 92, TOP = 40, UNDER = 26, STEP = 25, ARCS = 60, BOX = 22;
const MAX_TABLE = 10;

const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, x] of Object.entries(attrs)) el.setAttribute(k, x);
  return el;
};

function parts(v) {
  if (v.lz) return v.lz;
  const h = { svg: svgEl('svg', { class: 'huf-svg lz-svg' }), tabs: make('huf-tabs'), hand: make('lz-hand'), table: make('lz-table'), bars: make('huf-bars') };
  const heads = ['back', 'copy', 'own', 'bad'].map((k) => `<marker id="lz-m-${k}" class="lz-m-${k}" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="4.5" markerHeight="4.5" orient="auto"><path d="M0 0 L8 4 L0 8 Z"/></marker>`).join('');
  h.svg.innerHTML = `<defs>${heads}</defs>`;
  for (const k of ['win', 'ahead']) { h[k] = svgEl('rect', { class: `lz-band lz-${k}`, rx: 6, y: TOP - 5 }); h.svg.append(h[k]); }
  h.pic = svgEl('g');
  h.svg.append(h.pic);
  h.left = make('huf-left', h.svg);
  h.stage = make('lz-stage', make('lz-top', h.tabs, h.hand), make('huf-main', h.left, make('huf-right', h.table, h.bars)));
  v.track.append(h.stage);
  v.lz = h;
  return h;
}

/* ---------- the picture ---------- */

const heightOf = (F) => TOP + F.cell + UNDER + Math.max(F.rows * STEP + (F.more ? 18 : 0), F.arcs ? ARCS : 0) + 4;

function box(x, y, size, high, ch, look, mark) {
  return `<g class="lz-c lz-${look}${mark ? ' lz-mark' : ''}"><rect x="${x + 1}" y="${y}" width="${size - 2}" height="${high}" rx="4"/><text x="${x + size / 2}" y="${y + high / 2 + 5}">${esc(ch)}</text></g>`;
}

function rowHtml(r, k, C) {
  const y = TOP + C + UNDER + k * STEP, X = (n) => LEFT + n * C, end = X(r.side) + 10;
  const cells = r.cells.map((c, n) => box(X(r.from + n), y, C, BOX, c.ch, c.look)).join('');
  return `<g class="lz-row${r.isNow ? ' lz-row-now' : ''}${r.best ? ' lz-row-best' : ''}${r.isNew ? ' lz-new' : ''}" data-step="${r.step}"><title>offset ${r.o} — click to jump to it</title><rect class="lz-hit" x="0" y="${y}" width="${end + 84}" height="${BOX}"/>
    <text class="lz-rl" x="0" y="${y + 15}">offset ${r.o}</text>${cells}${r.ended ? `<text class="lz-rn" x="${end}" y="${y + 15}">length ${r.n}${r.best ? ' ★' : ''}</text>` : ''}</g>`;
}

function drawPicture(h, f, animate) {
  const F = f.fit, p = f.picture, C = F.cell, W = LEFT + F.n * C + SIDE, H = heightOf(F), X = (n) => LEFT + n * C, mid = (n) => X(n) + C / 2;
  h.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  h.svg.style.width = `${W}px`;
  h.svg.classList.toggle('lz-still', !animate);
  for (const k of ['win', 'ahead']) {
    const at = p && p[k], on = !!at && at[1] > at[0];
    h[k].style.opacity = on ? '1' : '0';
    h[k].setAttribute('height', C + 10);
    if (!at) continue;
    h[k].style.transform = `translateX(${X(at[0]) - 1}px)`;
    h[k].style.width = `${(at[1] - at[0]) * C + 2}px`;
  }
  if (!p) { setHtml(h.pic, ''); return; }
  const under = TOP + C + UNDER, bottom = under + p.rows.length * STEP, out = [];
  if (p.win) {
    const x = X(p.win[1]);
    out.push(`<line class="lz-pos" x1="${x}" x2="${x}" y1="${TOP - 10}" y2="${Math.max(bottom, TOP + C + 8)}"/>`);
    if (p.win[1] > p.win[0]) out.push(`<text class="lz-lab lz-lab-win" x="${x - 6}" y="11">search window</text>`);
    out.push(`<text class="lz-lab lz-lab-ahead" x="${x + 6}" y="11">lookahead buffer</text>`);
  }
  p.cells.forEach((c, k) => out.push(box(X(k), TOP, C, C, c.ch, c.look, c.mark), `<text class="lz-idx" x="${mid(k)}" y="${TOP + C + 16}">${k}</text>`));
  for (let k = p.under; k < 0; k++) out.push(box(X(k), TOP, C, C, '', 'bad'));
  if (p.ask >= 0) out.push(box(X(p.ask), TOP, C, C, '?', p.askBad ? 'bad' : 'ask'), `<text class="lz-idx" x="${mid(p.ask)}" y="${TOP + C + 16}">${p.ask}</text>`);
  for (const b of p.blocks) out.push(`<rect class="lz-block" data-step="${b.step}" x="${X(b.from) + 0.5}" y="${TOP - 1.5}" width="${(b.to - b.from) * C - 1}" height="${C + 3}" rx="5"><title>${esc(b.text)} — click to jump to it</title></rect>`);
  if (p.arrow) {
    const { from, to, bad } = p.arrow, d = from === to ? 7 : 0;
    out.push(`<path class="lz-arrow${bad ? ' lz-arrow-bad' : ''}" marker-end="url(#lz-m-${bad ? 'bad' : 'back'})" d="M ${mid(from) + d} ${TOP - 7} V 22 H ${mid(to) - d} V ${TOP - 7}"/>`);
  }
  p.rows.forEach((r, k) => out.push(rowHtml(r, k, C)));
  if (p.others > 0) out.push(`<text class="lz-rl" x="0" y="${bottom + 13}">and ${p.others} other offset${p.others === 1 ? '' : 's'}, none longer</text>`);
  for (const a of p.arcs) {
    const x = mid(a.from), z = mid(a.to), y = TOP + C + 21, deep = Math.min(ARCS - 14, 14 + 5 * (a.to - a.from));
    out.push(`<path class="lz-arc${a.own ? ' lz-arc-own' : ''}${a.now ? ' lz-arc-now' : ''}${a.next ? ' lz-arc-next' : ''}" marker-end="url(#lz-m-${a.own ? 'own' : 'copy'})" d="M ${x} ${y} Q ${(x + z) / 2} ${y + 2 * deep} ${z} ${y + 1}"/>`);
  }
  setHtml(h.pic, out.join(''));
}

/* ---------- the tuple in hand, the table, the sizes ---------- */

const handHtml = (t) => (!t ? '' : `<span class="huf-lab">${t.name}</span><span class="lz-tuple lz-${t.state}">(<b class="lz-t-o">${t.o}<u>offset</u></b>, <b class="lz-t-l">${t.l}<u>length</u></b>, <b class="lz-t-c">${esc(t.c)}<u>next char</u></b>)</span>`);

function tableHtml(t) {
  if (!t.rows.length) return '';
  const bits = (b) => (b ? `<span class="lz-t-o">${b.o}</span> <span class="lz-t-l">${b.l}</span> <span class="lz-t-c">${b.c}</span>` : '');
  const row = (r) => `<tr class="${r.tag ? `huf-r-${r.tag}` : ''}" data-step="${r.step}" title="click to jump to it"><td>(<span class="lz-t-o">${r.o}</span>, <span class="lz-t-l">${r.l}</span>, <span class="lz-t-c">${esc(r.c)}</span>)</td><td><span class="lz-t-l">${esc(r.copy)}</span><span class="lz-t-c">${esc(r.next)}</span></td><td class="lz-bits">${bits(r.bits)}</td><td class="huf-tb">${r.n === null ? '' : `<b>${r.n}</b>`}</td></tr>`;
  return `<table class="huf-tab lz-tab"><tr><th title="(offset, length, next character)">tuple</th><th title="the part of the text it stands for: what is copied, then the next character">text</th><th class="lz-bits" title="the offset and the length, each plus 1, in Elias omega; the next character in Huffman">in binary</th><th class="huf-tb">bits</th></tr>${t.rows.map(row).join('')}${t.total === null ? '' : `<tr class="huf-r-all"><th>all</th><td></td><td class="lz-bits"></td><td class="huf-tb"><b>${t.total}</b></td></tr>`}</table>`;
}

function barsHtml(f) {
  if (!f.bars) return '';
  const most = Math.max(...f.bars.map((b) => b.bits));
  return `${f.bars.map((b, k) => `<div class="huf-bar${k ? '' : ' huf-bar-main'}"><span>${b.name}</span><i style="width:${(b.bits / most) * 70}px"></i><b>${b.bits} bits</b></div>`).join('')}
    <p>LZ77: both numbers, plus 1, in Elias omega; the next character in Huffman. Fixed: ${f.each} bit${f.each === 1 ? '' : 's'} a letter.</p>`;
}

/* ---------- the stage ---------- */

function fit(v, h, f) {
  const F = f.fit, W = LEFT + F.n * F.cell + SIDE, rows = Math.min(F.table, MAX_TABLE);
  const w = fitStage(v, h, { W, H: heightOf(F), right: (rows + 2) * ROW + 10 + (F.bars ? BARS : 0), top: () => HEAD, shrink: 0.75, key: JSON.stringify(F) });
  if (w === null) return;
  h.table.classList.toggle('lz-wide', F.piece + F.bits > 24);
}

// In a pane that is too short for the stage: scroll the text and what is under it into view.
function follow(v, h, f) {
  const svg = h.svg.getBoundingClientRect(), k = svg.height / heightOf(f.fit), { rows, arcs } = f.picture;
  keepInView(v, svg.top, svg.top + (TOP + f.fit.cell + UNDER + (rows.length ? rows.length * STEP : arcs.length ? ARCS : 0)) * k);
}

function draw(v, f, fr) {
  const h = parts(v), n = f.table.rows.length;
  setHtml(h.tabs, tabsHtml(f.stages));
  setHtml(h.hand, handHtml(f.hand));
  fit(v, h, f);
  drawPicture(h, f, fr.newStep && fr.ms > 0);
  setHtml(h.table, tableHtml(f.table));
  if (h.count !== n) { h.count = n; h.table.scrollTop = h.table.scrollHeight; }
  setHtml(h.bars, barsHtml(f));
  if (fr.newStep && f.picture) follow(v, h, f);
}

const chip = (text) => `<span class="tp-ptr">${text}</span>`;

export default {
  facts,
  cls: 'lz-pane',
  legend: [
    ['lz-sw-win', 'search window'], ['lz-sw-ahead', 'lookahead buffer'], ['lz-sw-copy', 'a match, or a copy'], ['lz-sw-next', 'the next character'],
    ['lz-sw-own', 'copied from the same tuple’s copy'], ['lz-sw-rest', 'not reached yet'], ['bst-sw-err', 'a difference, or rejected'],
  ],
  header: (f) => `<span class="tp-arr">${f.title}</span>${f.W === null ? '' : chip(`search window ${f.W}`)}${f.L === null ? '' : chip(`lookahead buffer ${f.L}`)}`,
  counters: (f) => (f.kind === 'encode' ? [`characters <b>${f.done}</b> / ${f.of}`, `tuples <b>${f.made}</b>`] : [`tuples read <b>${f.done}</b> / ${f.of}`, `characters <b>${f.made}</b>`]),
  draw,
};
