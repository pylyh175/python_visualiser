/* ═══════════════ N-Queens mode (2026-12-09 N-Queens design) ═══════════════
   What N-Queens draws in the recursion pane (recursions.js has the contract), from the
   frames of nQueensFacts.js:
   - the board: queens, the squares they attack shaded, the square being tried, and a
     line from each queen that attacks it when it is skipped (Q1, Q2, Q10); a dead end
     flashes its row with the reason on each square (Q11);
   - beside it the sets, a chip each, or the rows a helper such as is_safe compares with
     (Q3, Q14), and the solutions as small boards (Q5, Q15);
   - below them the tree of tries, faint where it is still to come; a tree that does not
     fit folds its finished branches into a count (Q4, Q13). */

import { setHtml, esc } from '../kits/graphDraw.js';
import { layoutTree } from '../kits/treeLayout.js';
import { elFor, dropStale, move } from './stage.js';
import * as facts from './nQueensFacts.js';

const { KINDS, SIGNS, sq } = facts;
const SIDE = 230;                    // the column beside the board (px)
const LOW = 440;                     // in a pane lower than this the tree goes beside the board (px)
const ROW = 22, PAD = 4;             // the least room for a level of the tree, and for a glow (px)
const LOOKS = [{ font: 12, gap: 6, node: 20, side: 46 }, { font: 10, gap: 3, node: 16, side: 40 }, { font: 9, gap: 1, node: 14, side: 0 }];
const COLORS = { col: '#f472b6', pos: '#22d3ee', neg: '#a78bfa', row: '#fb923c' };

function stageOf(v) {
  if (v.nq) return v.nq;
  v.track.innerHTML = '<div class="nq-top"><div class="nq-wrap"><div class="nq-board"></div><svg class="nq-lines"></svg></div><div class="nq-side"><div class="nq-chips"></div><div class="nq-gallery"></div></div></div><div class="nq-tree"></div>';
  const q = (s) => v.track.querySelector(s);
  v.nq = { top: q('.nq-top'), wrap: q('.nq-wrap'), board: q('.nq-board'), lines: q('.nq-lines'), chips: q('.nq-chips'), gallery: q('.nq-gallery'), tree: q('.nq-tree'), queens: new Map() };
  return v.nq;
}

const attackTitle = (a) => `${sq(a.r, a.c)}: attacked along the ${a.by.map((b) => `${KINDS[b.kind]} of the queen at ${sq(b.r, b.c)}`).join(', and the ')}`;

function drawBoard(v, S, f, { forward, newStep, ms }) {
  if (!f.draw) {
    S.wrap.style.cssText = 'width:0;height:0';
    setHtml(S.board, '');
    dropStale(S.queens, []);
    setHtml(S.lines, '');
    S.wrap.dataset.none = f.n === null || f.n < 0 ? 'no board' : f.n === 0 ? 'an empty board' : `${f.n} × ${f.n}: too big to draw`;
    return;
  }
  delete S.wrap.dataset.none;
  const n = f.n, low = v.track.classList.contains('nq-low'), room = low ? Math.min(210, v.track.clientHeight - 30) : Math.min(S.top.clientWidth - SIDE - 24, 300);
  const cell = Math.max(14, Math.min(46, Math.floor(room / (n + 0.7)))), lab = Math.round(cell * 0.6), px = cell * n;
  S.wrap.style.cssText = `width:${px + lab}px;height:${px + lab}px;--nq-cell:${cell}px`;
  const hit = new Map(f.attacked.map((a) => [`${a.r},${a.c}`, a]));
  const html = [];
  for (let r = 0; r < n; r++) {
    html.push(`<span class="nq-lab${r === f.row ? ' nq-lab-now' : ''}" style="left:0;top:${lab + r * cell}px;width:${lab}px;height:${cell}px">${r}</span>`);
    for (let c = 0; c < n; c++) {
      const a = hit.get(`${r},${c}`), tryHere = f.trying && f.trying.r === r && f.trying.c === c, dead = f.dead && f.dead.row === r;
      const cls = ['nq-sq', (r + c) % 2 ? 'nq-dark' : 'nq-light', a ? 'nq-hit' : '', r === f.row ? 'nq-now' : '', tryHere ? `nq-try${f.trying.verdict ? ` nq-try-${f.trying.verdict}` : ''}` : '', dead ? 'nq-dead' : ''].filter(Boolean).join(' ');
      const mark = dead && f.dead.marks[c] ? SIGNS[f.dead.marks[c]] : '';
      html.push(`<i class="${cls}" style="left:${lab + c * cell}px;top:${lab + r * cell}px${a ? `;--nq-hits:${Math.min(3, a.by.length)}` : ''}"${a ? ` title="${esc(attackTitle(a))}"` : ''}>${esc(mark)}</i>`);
    }
  }
  for (let c = 0; c < n; c++) html.push(`<span class="nq-lab" style="left:${lab + c * cell}px;top:0;width:${cell}px;height:${lab}px">${c}</span>`);
  setHtml(S.board, html.join(''));

  dropStale(S.queens, f.queens.map((q) => q.key));
  for (const q of f.queens) {
    const d = elFor(S.queens, q.key, 'nq-queen', S.wrap), to = { x: lab + q.c * cell, y: lab + q.r * cell };
    d.at = to;
    d.el.textContent = '♛';
    d.el.className = `nq-queen nq-queen-${q.state}`;
    d.el.title = `the queen at ${sq(q.r, q.c)}`;
    d.el.style.cssText = `width:${cell}px;height:${cell}px;font-size:${Math.round(cell * 0.72)}px;transform:${move(to)}`;
    if (q.state === 'new' && forward && newStep && ms) v.flights.push(d.el.animate([{ transform: `${move({ x: to.x, y: to.y - cell * 0.6 })} scale(1.4)`, opacity: 0 }, { transform: move(to), opacity: 1 }], { duration: ms, easing: 'ease-out' }));
  }

  // From each queen that attacks the square to it.
  const mid = (p) => ({ x: lab + (p.c + 0.5) * cell, y: lab + (p.r + 0.5) * cell });
  S.lines.setAttribute('width', px + lab);
  S.lines.setAttribute('height', px + lab);
  setHtml(S.lines, f.lines.map((l) => {
    const a = mid(l.from), b = mid(l.to), t = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${COLORS[l.kind]}"/><circle cx="${b.x}" cy="${b.y}" r="${cell * 0.18}" fill="${COLORS[l.kind]}"/><text x="${t.x}" y="${t.y}" fill="${COLORS[l.kind]}">${esc(SIGNS[l.kind])}</text>`;
  }).join(''));
}

function drawChips(S, f) {
  if (f.scan) {
    const rows = f.scan.rows.map((q) => `<i class="${q.r === f.scan.at ? (f.scan.hit ? 'nq-v-hit' : 'nq-v-ok') : ''}" title="${esc(`the queen at ${sq(q.r, q.c)}`)}">row ${q.r}: ${q.c}</i>`).join('');
    setHtml(S.chips, `<div class="nq-chip"><span class="nq-chip-name">${esc(f.scan.name)}</span><span class="nq-chip-expr">the queens above, one by one</span><span class="nq-vals">${rows || '<em>no queen yet</em>'}</span></div>`);
    return;
  }
  setHtml(S.chips, f.chips.map((x) => {
    const vals = x.values.map((v) => `<i class="${v === x.probe ? 'nq-v-hit' : ''}${x.added.includes(v) ? ' nq-v-add' : ''}">${esc(v)}</i>`);
    if (x.probe !== null && !x.hit) vals.push(`<i class="nq-v-ok" title="not in the set: free">${esc(x.probe)}?</i>`);
    vals.push(...x.removed.map((v) => `<i class="nq-v-del" title="just removed">${esc(v)}</i>`));
    return `<div class="nq-chip" style="--nq-kind:${COLORS[x.kind]}"><span class="nq-chip-name">${esc(x.name)}</span><span class="nq-chip-expr">${esc(KINDS[x.kind])}: ${esc(x.expr)}</span><span class="nq-vals">${vals.join('') || '<em>empty</em>'}</span></div>`;
  }).join(''));
}

function drawGallery(v, S, f, { forward, newStep, ms }) {
  const n = f.n, mini = Math.max(4, Math.min(9, Math.floor(56 / Math.max(1, n || 1))));
  const card = (x) => {
    const has = new Set(x.cells.map(([r, c]) => `${r},${c}`));
    const grid = f.draw ? `<span class="nq-mini" style="grid-template-columns:repeat(${n},${mini}px);grid-auto-rows:${mini}px">${Array.from({ length: n * n }, (_, k) => `<b class="${has.has(`${Math.floor(k / n)},${k % n}`) ? 'nq-mq' : (Math.floor(k / n) + k) % 2 ? 'nq-md' : ''}"></b>`).join('')}</span>` : `<span class="nq-mini-text">${esc(x.cells.map(([, c]) => c).join(' '))}</span>`;
    return `<button type="button" class="nq-card nq-card-${x.state}" data-way="${x.k}" data-step="${x.step}" title="way ${x.k + 1} — click to jump to it">${grid}<span>way ${x.k + 1}${x.mirror !== null ? ` <em>↔ ${x.mirror + 1}</em>` : ''}</span></button>`;
  };
  const head = `<span class="nq-gal-label">${esc(f.result || 'solutions')}</span>`;
  setHtml(S.gallery, `${head}${f.gallery.map(card).join('')}${f.more ? `<span class="nq-more">+${f.more} more</span>` : ''}${!f.gallery.length ? '<span class="nq-more">none yet</span>' : ''}`);
  // The board flies down into its card.
  const to = f.fly !== null && forward && newStep && ms ? S.gallery.querySelector(`[data-way="${f.fly}"]`) : null;
  if (!to || !f.draw) return;
  const a = S.wrap.getBoundingClientRect(), b = to.getBoundingClientRect();
  if (!b.width) return;
  const scale = Math.min(4, a.width / b.width);
  v.flights.push(to.animate([{ transform: `translate(${a.left + a.width / 2 - (b.left + b.width / 2)}px, ${a.top + a.height / 2 - (b.top + b.height / 2)}px) scale(${scale})`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: ms * 1.5, easing: 'ease-in' }));
}

// Only what the open calls tried; a finished call with more under it shows its count.
function folded(nodes) {
  const open = new Set(nodes.filter((x) => x.kind === 'root' || x.state === 'open' || x.state === 'active').map((x) => x.key));
  const parents = new Set(nodes.map((x) => x.parent));
  return nodes.filter((x) => x.parent === null || open.has(x.parent)).map((x) => (x.kind !== 'skip' && !open.has(x.key) && parents.has(x.key) ? { ...x, count: true } : x));
}
const labelOf = (x) => `${x.text}${x.count ? (x.sols ? ` ✓${x.sols}` : x.state === 'dead' || x.state === 'done' ? ' ✗' : '') : x.kind === 'sol' && x.state !== 'todo' ? '✓' : ''}`;

function arrange(f, W) {
  for (const nodes of [f.tree, folded(f.tree)]) for (const look of LOOKS) {
    const placed = nodes.map((x) => ({ ...x, id: x.key, w: x.kind === 'root' ? 14 : x.kind === 'skip' ? Math.round(look.font * 0.9 + 3) : Math.round(Math.max(look.node - 2, labelOf(x).length * look.font * 0.62 + 8)) }));
    const L = layoutTree(placed, { gapX: look.gap });
    if (L.width + look.side <= W || (nodes !== f.tree && look === LOOKS[LOOKS.length - 1])) return { nodes: placed, look, L };
  }
  return null;
}

function drawTree(S, f) {
  if (!f.tree.length) { setHtml(S.tree, ''); return; }
  S.tree.style.minHeight = `${f.depth * ROW + 20 + 2 * PAD}px`;
  const W = S.tree.clientWidth, H = S.tree.clientHeight, { nodes, look, L } = arrange(f, W), node = look.node;
  const row = Math.max(ROW, Math.min(node * 2, (H - node - 2 * PAD) / Math.max(1, f.depth)));
  const dx = look.side + Math.max(0, (W - look.side - L.width) / 2);
  const at = new Map(nodes.map((x) => [x.key, { x: dx + L.pos.get(x.key).x, y: PAD + L.pos.get(x.key).depth * row }]));
  const lit = (x) => x.state === 'open' || x.state === 'active';
  const edges = nodes.filter((x) => x.parent !== null && at.has(x.parent)).sort((a, b) => lit(a) - lit(b)).map((x) => {
    const a = at.get(x.parent), b = at.get(x.key), y = a.y + (L.pos.get(x.parent).depth ? node : 14), m = (y + b.y) / 2;
    return `<path class="nq-edge nq-edge-${lit(x) ? 'lit' : x.state}" d="M${a.x} ${y}C${a.x} ${m} ${b.x} ${m} ${b.x} ${b.y}"/>`;
  });
  const levels = look.side ? Array.from({ length: f.depth - 1 }, (_, d) => `<span class="nq-level" style="left:${dx - look.side}px;top:${PAD + (d + 1) * row}px;font-size:${look.font - 1}px;line-height:${node}px">row ${d}</span>`).join('') : '';
  setHtml(S.tree, `<svg width="${Math.max(W, L.width + dx)}" height="${f.depth * row + node + PAD}">${edges.join('')}</svg>${levels}${
    nodes.map((x) => `<button type="button" class="nq-node nq-node-${x.kind} nq-is-${x.state}" data-step="${x.step}" title="${esc(`${x.title} — click to jump to it`)}" style="left:${at.get(x.key).x - x.w / 2}px;top:${at.get(x.key).y + (x.kind === 'skip' ? node * 0.2 : 0)}px;width:${x.w}px;height:${x.kind === 'skip' ? Math.round(node * 0.6) : x.kind === 'root' ? 14 : node}px;font-size:${x.kind === 'skip' ? look.font - 2 : look.font}px;line-height:${x.kind === 'skip' ? Math.round(node * 0.6) : node}px">${esc(labelOf(x))}</button>`).join('')}`);
}

const counters = (f) => {
  const k = f.counts.skips, skips = k.col + k.pos + k.neg + k.row + k.none;
  return [`tries <b>${f.counts.tries}</b>`, `skips <b>${skips}</b> <span class="nq-split">| ${k.col} / ${k.pos} \\ ${k.neg}</span>`, `queens placed <b>${f.counts.placed}</b>`, `dead ends <b>${f.counts.dead}</b>`, `ways <b>${f.counts.found}</b>${f.total !== null ? ` of ${f.total}` : ''}`];
};

export default {
  facts,
  cls: 'nq-pane',
  legend: [['nq-sw-queen', 'queen'], ['nq-sw-hit', 'attacked'], ['nq-sw-try', 'square tried'], ['nq-sw-col', '| column'], ['nq-sw-pos', '/ diagonal'], ['nq-sw-neg', '\\ diagonal'], ['nq-sw-dead', 'dead end'], ['nq-sw-open', 'open calls'], ['nq-sw-skip', 'skipped'], ['nq-sw-sol', 'solution']],
  header: (f) => `<span class="tp-arr">n = ${esc(f.n === null ? '?' : f.n)}</span>${f.row !== null ? `<span class="tp-ptr">row = ${esc(f.row)}</span>` : ''}`,
  counters,
  draw(v, f, fr) {
    const S = stageOf(v);
    v.track.classList.toggle('nq-low', v.body.clientHeight < LOW && v.body.clientWidth >= 560);
    drawBoard(v, S, f, fr);
    drawChips(S, f);
    drawGallery(v, S, f, fr);
    drawTree(S, f);
  },
};
