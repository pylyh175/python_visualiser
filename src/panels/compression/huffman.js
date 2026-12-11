/* ═══════════════ Huffman Coding mode (2026-12-11 Huffman design) ═══════════════
   What Huffman coding draws, from the frames of huffFacts.js. The generic recursion pane
   (recursionPane.js, contract in recursions.js) draws the strip of texts, caption, rules
   and legend; this file draws its stage (Q15):
   - on top, the stages of the text, to jump to (Q4), then the text: a letter with its
     code under it, and the bits that are not decoded yet (Q12, Q13);
   - on the left, the tree in the look of the BST's (.bst-* in style.css). Its nodes are
     keyed by the tracer's id, so a merge slides them under their new parent (Q2, Q3);
   - on the right, the code table, the sums of the merges, and the three sizes (Q6).
   Sizes are fixed (huffFacts.js), so one CSS zoom, fitted to the largest view of the run,
   holds for every step (Q15). */

import { esc } from '../kits/graphDraw.js';
import * as facts from './huffFacts.js';

const { NODE_H, LEVEL } = facts;
// The sizes that style.css matches: the right column, a row of the table, the stages'
// row, a line of letters and codes, the gap between the parts, the sums and the bars.
const RIGHT = 300, ROW = 23, TABS = 32, LINE = 48, GAP = 24, REST = 170;

const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, x] of Object.entries(attrs)) el.setAttribute(k, x);
  return el;
};
const put = (el, html) => { if (el._html !== html) { el.innerHTML = html; el._html = html; } };
const at = (x, y) => `translate(${x}px, ${y}px)`;

function parts(v) {
  if (v.huf) return v.huf;
  const make = (c, ...kids) => { const el = document.createElement('div'); el.className = c; el.append(...kids); return el; };
  const h = { svg: svgEl('svg', { class: 'huf-svg' }), nodes: new Map(), edges: new Map(), bits: new Map() };
  for (const k of ['gLab', 'gEdge', 'gBit', 'gNode']) { h[k] = svgEl('g'); h.svg.append(h[k]); }
  Object.assign(h, { tabs: make('huf-tabs'), tape: make('huf-tape'), empty: make('huf-empty'), table: make('huf-table'), sums: make('huf-sums'), bars: make('huf-bars') });
  h.stage = make('huf-stage', h.tabs, h.tape, make('huf-main', make('huf-left', h.svg, h.empty), make('huf-right', h.table, h.sums, h.bars)));
  v.track.append(h.stage);
  v.huf = h;
  return h;
}

/* ---------- the tree ---------- */

// The element for a key, made when it is new; then out of the way of its own transition.
function keyed(map, key, parent, build) {
  if (map.has(key)) return { el: map.get(key), fresh: false };
  const el = build();
  parent.append(el);
  map.set(key, el);
  return { el, fresh: true };
}
function dropStale(map, keep) {
  for (const [k, el] of map) if (!keep.has(k)) { el.remove(); map.delete(k); }
}
// Slides an element to its place. A new one grows there; on a jump nothing moves.
function slide(el, p, fresh, animate) {
  if (fresh || !animate) {
    el.style.transition = 'none';
    el.style.transform = fresh && animate ? `${at(p.x, p.y)} scale(0.4)` : at(p.x, p.y);
    el.style.opacity = fresh && animate ? '0' : '1';
    void el.getBoundingClientRect();
    el.style.transition = '';
  }
  el.style.transform = at(p.x, p.y);
  el.style.opacity = '1';
}

const LOOK = { taken: 'bst-active', new: 'bst-new', front: 'huf-front', cur: 'bst-active', path: 'bst-path', faint: 'huf-faint', found: 'bst-found', bad: 'bst-dup' };

function newNode() {
  const g = svgEl('g');
  g.append(
    svgEl('rect', { class: 'bst-box', y: 0, height: NODE_H }),
    svgEl('text', { class: 'bst-key', 'text-anchor': 'middle' }),
    svgEl('text', { class: 'bst-item', 'text-anchor': 'middle', y: 31 }),
    svgEl('text', { class: 'huf-note', 'text-anchor': 'middle', y: -5 }),
    svgEl('rect', { class: 'huf-pill', y: NODE_H + 3, height: 15, rx: 4 }),
    svgEl('text', { class: 'huf-code', 'text-anchor': 'middle', y: NODE_H + 14 }),
    svgEl('title'),
  );
  return g;
}

function drawNode(g, n) {
  const [box, big, small, note, pill, code, title] = g.children, tag = (t) => n.tags.includes(t);
  g.setAttribute('class', ['bst-node huf-node', n.leaf ? 'huf-leaf' : 'huf-inner', ...n.tags.map((t) => LOOK[t])].join(' '));
  box.setAttribute('x', -n.w / 2);
  box.setAttribute('width', n.w);
  box.setAttribute('rx', n.leaf ? 7 : NODE_H / 2);
  big.setAttribute('y', n.leaf ? 17 : 24);
  big.textContent = n.leaf ? n.sym : n.f;
  small.textContent = n.leaf ? `×${n.f}` : '';
  note.textContent = n.note || (tag('front') ? 'front ▾' : '');
  // The code: of the path so far in yellow, else the letter's own.
  const text = n.so || n.code, w = text.length * 6.6 + 8;
  code.textContent = text;
  pill.setAttribute('x', -w / 2);
  pill.setAttribute('width', text ? w : 0);
  g.classList.toggle('huf-so', !!n.so);
  title.textContent = n.leaf ? `${n.sym} appears ${n.f} time${n.f === 1 ? '' : 's'}${n.code ? `, code ${n.code}` : ''}` : `the sum of the two nodes below: ${n.f}`;
}

function drawTree(h, f, animate) {
  const t = f.tree, W = f.fit.W + 4, H = f.fit.H, dx = t ? t.dx + 2 : 0;
  h.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  h.svg.style.width = `${W}px`;
  h.svg.style.visibility = t ? '' : 'hidden';   // its place is kept, so the table stays where it is
  h.empty.hidden = !!t;
  h.empty.textContent = f.empty;
  const nodes = t ? t.nodes : [], where = new Map(nodes.map((n) => [n.id, { x: n.x + dx, y: n.y }]));
  const label = (l) => `<text class="huf-qname" x="${l.x + dx}" y="11">${esc(l.name)}</text>`;
  put(h.gLab, t ? t.labels.map(label).join('') : '');
  for (const n of nodes) {
    const { el, fresh } = keyed(h.nodes, n.id, h.gNode, newNode);
    drawNode(el, n);
    slide(el, where.get(n.id), fresh, animate);
  }
  const edges = t ? t.edges.filter((e) => where.has(e.id) && where.has(e.up)) : [];
  for (const e of edges) {
    const p = where.get(e.up), c = where.get(e.id), mark = e.tags[0] ? ` huf-e-${e.tags[0]}` : '';
    const { el } = keyed(h.edges, e.id, h.gEdge, () => svgEl('path'));
    el.setAttribute('class', `bst-edge${e.tags[0] === 'path' ? ' bst-edge-path' : mark}`);
    el.setAttribute('d', `M ${p.x} ${p.y + NODE_H} L ${c.x} ${c.y}`);
    const bit = keyed(h.bits, e.id, h.gBit, () => { const g = svgEl('g'); g.append(svgEl('circle', { r: 8 }), svgEl('text', { 'text-anchor': 'middle', y: 4 })); return g; });
    bit.el.setAttribute('class', `huf-bit${mark}`);
    bit.el.lastChild.textContent = e.bit;
    slide(bit.el, { x: p.x + (c.x - p.x) * 0.55, y: p.y + NODE_H + (LEVEL - NODE_H) * 0.55 }, bit.fresh, animate);
  }
  dropStale(h.nodes, new Set(nodes.map((n) => n.id)));
  const kept = new Set(edges.map((e) => e.id));
  dropStale(h.edges, kept);
  dropStale(h.bits, kept);
}

/* ---------- the text, the table, the sizes ---------- */

const tabsHtml = (f) => f.stages.map((s, k) => `<button type="button" class="huf-stagetab huf-st-${s.state}" data-step="${s.step}"${s.state === 'now' ? ' aria-current="step"' : ''} title="${s.name} — click to jump to it"><i>${s.state === 'done' ? '✓' : f.stages.length > 1 ? k + 1 : '▸'}</i>${s.name}</button>`).join('<span class="huf-then">›</span>');

// A letter over its code; then a bit at a time for what is still to decode.
function tapeHtml(t) {
  if (!t) return '';
  const cells = t.cells.map((c, k) => `<span class="huf-cell${k % 2 ? ' huf-odd' : ''}${c.state ? ` huf-${c.state}` : ''}" style="min-width:${facts.cellW(c.len)}px"><b>${esc(c.top)}</b><i>${c.bits}</i></span>`).join('');
  const rest = [...t.rest].map((b, k) => `<span class="huf-cell huf-rest${!k && t.next ? ' huf-next' : ''}"><b></b><i>${b}</i></span>`).join('');
  return `<span class="huf-lab">${t.label}</span>${cells}${rest}`;
}

function tableHtml(t, n) {
  if (!t) return '';
  const row = (r) => (r.tag === 'ghost' ? `<tr class="huf-r-ghost"><th>${esc(r.c)}</th><td>?</td><td colspan="2">not in the table</td></tr>`
    : `<tr class="${r.tag ? `huf-r-${r.tag}` : ''}"><th>${esc(r.c)}</th><td>${r.n}</td><td class="huf-tc">${r.code === null ? '' : r.code === '' ? '(empty)' : r.code}</td><td class="huf-tb">${r.bits === null ? '' : `${r.n} × ${r.code.length} = <b>${r.bits}</b>`}</td></tr>`);
  const all = t.rows.length ? `<tr class="huf-r-all"><th>all</th><td>${t.n}</td><td></td><td class="huf-tb">${t.total === null ? '' : `<b>${t.total}</b> bits`}</td></tr>` : '';
  return `<table class="huf-tab"><tr><th title="the letter">letter</th><th title="how often it appears">count</th><th title="the path to its leaf">code</th><th class="huf-tb" title="how many bits it takes: its count × the length of its code">count × length</th></tr>${t.rows.map(row).join('')}${all}</table>`;
}

const sumsHtml = (l) => (!l ? '' : `<div class="huf-lab" title="A merge puts every letter below it one level deeper, so each time one of them appears it takes one more bit">the sums of the merges add up to the bits</div><div class="huf-sum">${
  l.sums.map((x, k) => (k === l.sums.length - 1 && l.now ? `<b class="huf-sumnow">${x}</b>` : x)).join(' + ')}${l.all ? ` = <b>${l.sums.reduce((a, b) => a + b, 0)}</b>` : ' + …'}</div>`);

function barsHtml(bars) {
  if (!bars) return '';
  const most = Math.max(...bars.map((b) => b.bits));
  return `${bars.map((b, k) => `<div class="huf-bar${k ? '' : ' huf-bar-main'}" title="${b.title}"><span>${b.name}</span><i style="width:${(b.bits / most) * 70}px"></i><b>${b.bits} bits</b><em>${Number(b.per.toFixed(2))} a letter</em></div>`).join('')}
    <p>The code table must be stored too, so a short text can end up larger.</p>`;
}

/* ---------- the fit ---------- */

// One zoom for the stage, ×1 to ×2: the largest view of the run, the tree beside the
// table or above it, has to fit (Q15).
function fit(v, h, f) {
  const t = v.track, cs = getComputedStyle(t), px = (k) => parseFloat(cs[k]) || 0;
  const w = t.clientWidth - px('paddingLeft') - px('paddingRight');
  // The track only grows past the pane by what overflows it: without that, the room it has.
  const room = t.offsetHeight - Math.max(0, v.body.scrollHeight - v.body.clientHeight) - px('paddingTop') - px('paddingBottom');
  const F = f.fit, key = `${F.W}|${F.H}|${F.rows}|${F.tape}|${w}x${room}`;
  if (h.fitKey === key) return;
  h.fitKey = key;
  const lines = (z) => (!F.tape ? 0 : Math.ceil(F.tape / Math.max(60, w / z - 80)));
  const rightH = (F.rows + 2) * ROW + REST, top = (z) => TABS + lines(z) * LINE + 10;
  const side = (z) => w / z >= F.W + GAP + RIGHT;
  const holds = (z) => side(z) ? top(z) + Math.max(F.H, rightH) <= room / z : w / z >= Math.max(F.W, RIGHT) && top(z) + F.H + GAP + rightH <= room / z;
  let z = 2;
  while (z > 1 && !holds(z)) z = Math.round(z * 20 - 1) / 20;
  h.stage.style.zoom = z === 1 ? '' : String(z);
  // At ×1 the tree may shrink a little to stay beside the table, but not past reading.
  h.stage.classList.toggle('huf-stacked', w / z < F.W * 0.75 + GAP + RIGHT);
  h.tape.style.minHeight = `${lines(z) * LINE}px`;   // so the tree stays where it is
  h.table.style.minHeight = `${(F.rows + 2) * ROW}px`;
}

// In a pane that is too short for the stage: scroll the node in hand into view, under the
// caption (which sticks, in style.css).
function follow(v, h, f) {
  const { body } = v, n = body.scrollHeight > body.clientHeight + 1 && f.tree && f.tree.nodes.find((x) => x.tags.some((t) => /^(cur|found|bad|new|taken)$/.test(t)));
  if (!n) return;
  const svg = h.svg.getBoundingClientRect(), k = svg.height / f.fit.H, box = body.getBoundingClientRect();
  const top = svg.top + (n.y - 14) * k, bottom = svg.top + (n.y + NODE_H + 22) * k, ceiling = v.caption.getBoundingClientRect().height + box.top;
  if (bottom > box.bottom) body.scrollTop += bottom - box.bottom;
  else if (top < ceiling) body.scrollTop -= ceiling - top;
}

function draw(v, f, fr) {
  const h = parts(v);
  put(h.tabs, tabsHtml(f));
  put(h.tape, tapeHtml(f.tape));
  put(h.table, tableHtml(f.table));
  put(h.sums, sumsHtml(f.ledger));
  put(h.bars, barsHtml(f.bars));
  fit(v, h, f);
  drawTree(h, f, fr.newStep && fr.ms > 0);
  if (fr.newStep) follow(v, h, f);
}

const chip = (text) => `<span class="tp-ptr">${text}</span>`;

export default {
  facts,
  cls: 'huf-pane',
  legend: [
    ['huf-sw-leaf', 'a leaf: a letter × its count'], ['huf-sw-inner', 'an inner node: a sum'], ['huf-sw-front', 'front of its queue'],
    ['bst-sw-active', 'taken, or the node in hand'], ['bst-sw-path', 'the path to it'], ['bst-sw-found', 'the letter'], ['bst-sw-err', 'rejected'],
  ],
  header: (f) => `<span class="tp-arr">${f.title}</span>${f.of ? chip(`with the tree of ${f.of}`) : f.n ? `${f.known ? chip(`${f.n} letter${f.n === 1 ? '' : 's'}`) : ''}${chip(`${f.k} different`)}` : ''}`,
  counters: (f) => [
    ...(f.of ? [] : [`merges <b>${f.merged}</b> / ${f.merges}`]),
    ...(f.bits !== null && f.n && !f.of ? [`bits <b>${f.bits}</b>`, `per letter <b>${Number((f.bits / f.n).toFixed(2))}</b>`] : []),
  ],
  draw,
};
