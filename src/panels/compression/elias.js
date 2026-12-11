/* ═══════════════ Elias Omega mode (2026-12-11 Elias omega design) ═══════════════
   What Elias omega coding draws, from the frames of eliasFacts.js. The generic recursion
   pane (recursionPane.js, contract in recursions.js) draws the strip of calls, caption,
   rules and legend; this file draws its stage (Q8):
   - on top, the stream of bits. While numbers are encoded, each codeword joins it as a
     block; a decode starts from the bare bits, and a frame slides over the ones it reads
     (Q2, Q9);
   - on the left, a row per component: of the number being encoded, over its codeword
     (Q1), or of the codeword being decoded (Q10);
   - on the right, the table of codewords and the two sizes (Q3).
   Lengths are blue and N is green, everywhere (Q11). */

import { esc, setHtml } from '../kits/graphDraw.js';
import { make, fitStage, ROW } from './stageKit.js';
import * as facts from './eliasFacts.js';

// The sizes that style.css matches (px): a bit of the stream, at least and at most; the
// gap after a codeword; a line with the number above and the tag below; the label on the
// left.
const SMALL = 11, BIT = 15, GAP = 10, LINE = 60, TOP = 18, TALL = 22, LABEL = 56;
// A row, the codeword under them, the bars.
const LEVEL = 32, WORD = 64, BARS = 92;
const MAX_TABLE = 10;

function parts(v) {
  if (v.eo) return v.eo;
  const h = { cells: [], frames: [], cellBox: make('eo-cells'), wordBox: make('eo-boxes'), tag: make('eo-tag'), none: make('eo-none'), rows: make('eo-rows'), word: make('eo-word'), table: make('eo-table'), bars: make('eo-bars'), std: make('eo-std') };
  const label = make('huf-lab eo-label');
  label.textContent = 'stream';
  h.cellBox.append(h.wordBox, h.tag, h.none);
  h.stream = make('eo-stream', label, h.cellBox);
  h.left = make('huf-left eo-left', h.rows, h.word);
  h.main = make('huf-main', h.left, make('huf-right', h.table, h.bars));
  h.stage = make('eo-stage', h.stream, h.main, h.std);
  v.track.append(h.stage);
  v.eo = h;
  return h;
}

/* ---------- the stream ---------- */

const at = (p) => `translate(${p.x}px, ${p.y}px)`;

// Where each bit goes, left to right and line by line, with a gap after each codeword.
function layOut(s, width, bit) {
  const ends = new Set(s.words.map((w) => w.to));
  let x = 0, y = TOP;
  return s.cells.map((c, k) => {
    if (ends.has(k)) x += GAP;
    if (k && x + bit > width) { x = 0; y += LINE; }
    const p = { x, y };
    x += bit;
    return p;
  });
}
// The pieces of a run of bits, one per line.
function runs(where, from, to, bit) {
  const out = [];
  for (const p of where.slice(from, to)) {
    const last = out.at(-1);
    if (last && last.y === p.y) last.w = p.x + bit - last.x;
    else out.push({ x: p.x, y: p.y, w: bit });
  }
  return out;
}

function drawStream(h, f, animate) {
  const s = f.stream, { width, bit } = h, where = layOut(s, width, bit);
  h.stream.classList.toggle('eo-still', !animate);
  h.none.textContent = s.cells.length ? '' : 'empty';
  while (h.cells.length > s.cells.length) h.cells.pop().remove();
  s.cells.forEach((c, k) => {
    if (!h.cells[k]) { h.cells[k] = document.createElement('span'); h.cellBox.append(h.cells[k]); }
    const el = h.cells[k];
    el.textContent = c.b;
    el.className = `eo-bit eo-${c.look}`;
    el.style.transform = at(where[k]);
  });
  setHtml(h.wordBox, s.words.map((w) => runs(where, w.from, w.to, bit).map((r, k) => {
    const look = `style="left:${r.x - 2}px;top:${r.y - 2}px;width:${r.w + 4}px"`, text = k ? '' : `<b>${w.n}</b>`;
    return w.step === undefined ? `<div class="eo-box" ${look}>${text}</div>` : `<button type="button" class="eo-box" data-step="${w.step}" title="the codeword of ${w.n} — click to jump to it" ${look}>${text}</button>`;
  }).join('')).join(''));
  // The frame: kept from step to step, so that it slides to the next bits.
  const bits = s.frame ? runs(where, s.frame.from, s.frame.to, bit) : [];
  while (h.frames.length < bits.length) { h.frames.push(make('eo-frame')); h.cellBox.append(h.frames.at(-1)); }
  h.frames.forEach((el, k) => {
    el.hidden = !bits[k];
    el.classList.toggle('eo-frame-bad', !!s.frame && s.frame.bad);
    if (bits[k]) Object.assign(el.style, { transform: at({ x: bits[k].x - 2, y: bits[k].y - 2 }), width: `${bits[k].w + 4}px` });
  });
  h.tag.hidden = !bits.length;
  if (!bits.length) return;
  h.tag.textContent = s.frame.tag;
  h.tag.classList.toggle('eo-tag-bad', s.frame.bad);
  h.tag.style.transform = at({ x: Math.max(0, Math.min(bits[0].x - 2, width - 90)), y: bits[0].y + TALL + 5 });
}

/* ---------- the rows, the table ---------- */

const bitHtml = (b) => `<i class="eo-${b.look}">${b.b}</i>`;

const rowHtml = (r, decode) => `<div class="eo-row${r.isNew ? ' eo-new' : ''}${r.flips ? ' eo-flips' : ''}${r.bad ? ' eo-row-bad' : ''}"><span class="eo-name">${r.name}${decode ? '' : `<em>${esc(r.sum)}</em>`}</span><span class="eo-bits">${r.bits.map(bitHtml).join('')}</span><span class="eo-note">${r.note}</span></div>`;

const wordHtml = (f) => (f.word.length ? `<span class="eo-name huf-lab">codeword</span><span class="eo-bits">${f.word.map((p) => `<span class="eo-comp${p.isNew ? ' eo-joins' : ''}">${[...p.bits].map((b) => bitHtml({ b, look: p.look })).join('')}<u>${p.name}</u></span>`).join('')}</span><span class="eo-note"></span>` : '');

function tableHtml(t) {
  if (!t.rows.length) return '';
  const col = (r, show) => r.parts.map((p) => `<span class="eo-t-${p.look}">${show(p)}</span>`).join(' ');
  const row = (r) => `<tr class="${r.tag ? 'huf-r-read' : ''}" data-step="${r.step}" title="encode ${r.n} — click to jump to it"><th>${r.n}</th><td class="eo-parts">${col(r, (p) => p.value)}</td><td class="eo-code">${col(r, (p) => p.bits)}</td><td class="huf-tb">${r.bits === null ? '' : `<b>${r.bits}</b>`}</td></tr>`;
  return `<table class="huf-tab eo-tab"><tr><th>N</th><th class="eo-parts" title="the lengths in front of N, then N">components</th><th>codeword</th><th class="huf-tb">bits</th></tr>${t.rows.map(row).join('')}<tr class="huf-r-all"><th>all</th><td class="eo-parts"></td><td></td><td class="huf-tb">${t.own ? `<b>${t.own}</b>` : ''}</td></tr></table>`;
}

function barsHtml(f) {
  if (!f.sizes) return '';
  const most = Math.max(...f.sizes.map((b) => b.bits));
  return `${f.sizes.map((b, k) => `<div class="huf-bar${k ? '' : ' huf-bar-main'}"><span>${b.name}</span><i style="width:${(b.bits / most) * 70}px"></i><b>${b.bits} bits</b></div>`).join('')}
    <p>A fixed length of ${f.len} bit${f.len === 1 ? '' : 's'} is enough for the largest number so far, but the decoder must be told that.</p>`;
}

// Code in the other form: the same number in both (Q6).
const stdHtml = (s) => `<table class="huf-tab eo-tab"><tr><th>${s.n}</th><th>codeword</th></tr><tr><td>this code</td><td class="eo-code">${s.standard.join(' ')}</td></tr><tr><td>the lecture</td><td class="eo-code">${s.lecture.map((b, k) => `<span class="eo-t-${k === s.lecture.length - 1 ? 'N' : 'L'}">${b}</span>`).join(' ')}</td></tr></table>
  <p>The lecture changes the first bit of each length from 1 to 0, and puts no 0 at the end.</p>`;

/* ---------- the stage ---------- */

function fit(v, h, f) {
  const F = f.fit, size = Math.max(F.code, F.comp) > 24 ? 12 : 18;   // of a bit in a row
  const code = F.code * size + Math.max(0, F.parts - 1) * 8, comp = F.comp * size;
  const W = Math.max(F.encodes ? code + 240 : 0, F.decodes ? comp + 440 : 0), H = F.rows * LEVEL + (F.encodes ? WORD : 0), rows = Math.min(F.table, MAX_TABLE);
  // The stream on one line, if its bits can be small enough for that.
  const bit = (w) => Math.min(BIT, Math.floor((w - LABEL - F.words * GAP) / Math.max(1, F.stream)));
  const lines = (w) => (bit(w) >= SMALL ? 1 : Math.ceil((F.stream * BIT + F.words * GAP) / Math.max(BIT, w - LABEL - BIT)));
  const w = fitStage(v, h, { W, H, right: rows ? (rows + 2) * ROW + BARS : 0, top: (x) => lines(x) * LINE + 12, key: JSON.stringify(F) });
  if (w === null) return;
  h.width = w - LABEL;
  h.bit = bit(w) >= SMALL ? bit(w) : BIT;
  h.stream.style.height = `${lines(w) * LINE}px`;   // so the rows stay where they are
  h.left.style.minHeight = `${H}px`;
  h.left.style.width = `${W}px`;
  h.table.classList.toggle('eo-wide', F.code > 24);
  for (const [k, x] of [['--eo-bit', h.bit], ['--eo-size', size], ['--eo-code', code], ['--eo-comp', comp]]) h.stage.style.setProperty(k, `${x}px`);
}

function draw(v, f, fr) {
  const h = parts(v);
  h.stream.hidden = h.main.hidden = !!f.standard;
  h.std.hidden = !f.standard;
  if (f.standard) { setHtml(h.std, stdHtml(f.standard)); h.stage.style.zoom = ''; h.fitKey = ''; return; }
  const decode = f.kind === 'decode', n = f.table.rows.length;
  fit(v, h, f);
  drawStream(h, f, fr.newStep && fr.ms > 0);
  h.rows.classList.toggle('eo-decode', decode);
  setHtml(h.rows, f.chain.map((r) => rowHtml(r, decode)).join(''));
  setHtml(h.word, wordHtml(f));
  setHtml(h.table, tableHtml(f.table));
  if (h.count !== n) { h.count = n; h.table.scrollTop = h.table.scrollHeight; }
  setHtml(h.bars, barsHtml(f));
}

export default {
  facts,
  cls: 'eo-pane',
  legend: [
    ['eo-sw-L', 'a length'], ['eo-sw-N', 'N, the number'], ['eo-sw-cur', 'the bit that flips, or the bits being read'], ['eo-sw-rest', 'not read yet'], ['bst-sw-err', 'rejected'],
  ],
  header: (f) => `<span class="tp-arr">${f.title}</span>`,
  counters: (f) => (f.standard ? [] : f.kind === 'decode' ? [`bits read <b>${f.read}</b> / ${f.size}`, `numbers <b>${f.done}</b>`] : [`components <b>${f.joined}</b>`, `bits <b>${f.length}</b>`]),
  draw,
};
