/* ═══════════════ Permutations mode (2026-12-08 permutations design) ═══════════════
   What permutations draw in the recursion pane (recursions.js has the contract), from
   the frames of permutationsFacts.js:
   - the list: filled places are locked, and a choice and its undo have a colour each
     (Q2); equal values share a colour and have a letter (Q4);
   - the tree of choices below it, with the orders in the result at the bottom (Q1, Q3).
     What is still to come is faint. A tree that does not fit folds its finished
     branches into a count (Q5). */

import { setHtml, esc } from '../kits/graphDraw.js';
import { layoutTree } from '../kits/treeLayout.js';
import { elFor, dropStale, move } from './stage.js';
import * as facts from './permutationsFacts.js';

const TOP = 18, BOX = 34;            // where the list's boxes are, and their size (px)
const ROW = 24, NODE = 20;           // the least room for a level of the tree, and a node (px)
const MAX_ORDERS = 24;               // more than that, and the tree folds
const LOW = 440;                     // in a pane lower than this the tree goes beside the list (px)
const PAD = 4;                       // for the glow of what is at the top or bottom (px)
const LOOKS = [{ font: 18, gap: 64, side: 84, node: 28, high: 400 }, { font: 13, gap: 30, side: 62 }, { font: 12, gap: 14, side: 62 }, { font: 11, gap: 6, side: 62 }, { font: 11, gap: 4, side: 0 }, { font: 9, gap: 2, side: 0 }];
const HUES = ['#a78bfa', '#22d3ee', '#f472b6', '#a3e635', '#93c5fd', '#fdba74', '#e879f9', '#d1d5db'];

const color = (c) => HUES[c.hue % HUES.length];
const label = (c) => `${esc(c.text)}${c.mark ? `<sub>${c.mark}</sub>` : ''}`;

function stageOf(v) {
  if (v.perm) return v.perm;
  v.track.innerHTML = '<div class="pm-list"><div class="pm-back"></div></div><div class="pm-tree"></div>';
  const [list, tree] = v.track.children;
  v.perm = { list, tree, back: list.firstChild, cells: new Map(), markers: new Map() };
  return v.perm;
}

function drawList(v, S, f, { forward, newStep, ms }) {
  const W = S.list.clientWidth, n = f.cells.length, col = Math.min(54, (W - 8) / (n + 2)), left = (W - col * n) / 2, box = col - 10;
  const center = (k) => left + col * (k + 0.5);
  setHtml(S.back, n ? f.cells.map((c, k) => `<i class="pm-slot${k < f.filled ? ' pm-filled' : k === f.now ? ' pm-now' : ''}" style="left:${left + col * k + 2}px;width:${col - 4}px"></i><span class="pm-index" style="left:${center(k)}px">${k}</span>`).join('') : '<span class="pm-none">an empty list</span>');

  dropStale(S.cells, f.cells.map((c) => c.id));
  f.cells.forEach((c, k) => {
    const d = elFor(S.cells, c.id, 'pm-cell', S.list), from = d.at, to = { x: Math.round(center(k) - box / 2), y: TOP }, moved = f.moved && f.moved.ids.includes(c.id);
    d.at = to;
    setHtml(d.el, label(c));
    d.el.className = `pm-cell${c.extra ? ' pm-extra' : ''}${c.id === f.trying ? ' pm-try' : ''}${moved ? (f.moved.undo ? ' pm-undo' : ' pm-choose') : ''}`;
    d.el.style.cssText = `width:${box}px;--pm-color:${color(c)};transform:${move(to)}`;
    if (!from || !moved || !forward || !newStep || !ms) return;
    // Two that swap pass each other, above and below. One that stays pulses.
    const path = from.x === to.x ? [move(to), `${move(to)} scale(1.18)`, move(to)] : [from, { x: (from.x + to.x) / 2, y: TOP + (from.x < to.x ? -16 : 16) }, to].map(move);
    v.flights.push(d.el.animate(path.map((transform) => ({ transform })), { duration: ms * 1.5, easing: 'ease-in-out' }));
  });

  dropStale(S.markers, f.markers.map((m) => m.role));
  f.markers.forEach((m, k) => {
    const { el } = elFor(S.markers, m.role, `pm-marker pm-marker-${m.role}`, S.list);
    el.textContent = `▲ ${m.name}${m.said ? `=${m.value}` : ''}`;   // in a path the places are not the indexes
    el.style.cssText = `left:${center(m.pos)}px;top:${TOP + BOX + 18 + (f.markers.slice(0, k).some((x) => x.pos === m.pos) ? 15 : 0)}px`;
  });
}

// Only what the open calls tried; a call with more under it shows how many orders.
function folded(nodes) {
  const open = new Set(nodes.filter((x) => x.kind === 'root' || x.state === 'open' || x.state === 'active').map((x) => x.key));
  const parents = new Set(nodes.map((x) => x.parent));
  return nodes.filter((x) => x.parent === null || open.has(x.parent)).map((x) => (x.kind === 'call' && x.state === 'done' && parents.has(x.key) ? { ...x, count: x.orders } : x));
}

// The nodes to draw and where, in the first look that fits.
function arrange(f, W, H) {
  const orders = f.tree.filter((x) => x.kind === 'order').length;
  const ways = [...(orders > MAX_ORDERS ? [] : LOOKS.map((look) => [f.tree, look])), ...LOOKS.map((look) => [folded(f.tree), look])];
  for (const [nodes, look] of ways) {
    const widthOf = (x) => (x.kind === 'root' ? 14 : Math.max(x.kind === 'order' ? 14 : 18, (x.room || x.text.length + (x.mark ? 1 : 0) + (x.count ? String(x.count).length + 2 : 0)) * look.font * 0.62 + (look.font > 10 ? 10 : 3)));
    const placed = nodes.map((x) => ({ ...x, id: x.key, w: Math.round(widthOf(x)) })), L = layoutTree(placed, { gapX: look.gap });
    if ((look.high || 0) > H) continue;
    if (L.width + look.side <= W || look === LOOKS[LOOKS.length - 1] && nodes !== f.tree) return { nodes: placed, look, L };
  }
  return null;
}

function drawTree(S, f) {
  S.tree.style.minHeight = `${f.depth * ROW + NODE + 2 * PAD}px`;
  const W = S.tree.clientWidth, H = S.tree.clientHeight, { nodes, look, L } = arrange(f, W, H), node = look.node || NODE;
  const row = Math.max(ROW, Math.min(node * 2.2, (H - node - 2 * PAD) / Math.max(1, f.depth)));
  S.tree.style.setProperty('--pm-node', `${node}px`);
  const dx = look.side + Math.max(0, (W - look.side - L.width) / 2);
  const at = new Map(nodes.map((x) => [x.key, { x: dx + L.pos.get(x.key).x, y: PAD + L.pos.get(x.key).depth * row }]));
  const lit = (x) => x.state === 'open' || x.state === 'active' || x.state === 'new';
  const edges = nodes.filter((x) => x.parent !== null).sort((a, b) => lit(a) - lit(b)).map((x) => {
    const a = at.get(x.parent), b = at.get(x.key), y = a.y + (L.pos.get(x.parent).depth ? node : 14), mid = (y + b.y) / 2;
    return `<path class="pm-edge pm-edge-${lit(x) ? 'lit' : x.state}" d="M${a.x} ${y}C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}"/>`;
  });
  const rows = new Map(nodes.filter((x) => x.kind !== 'skip').map((x) => [x.depth, x.kind === 'order' ? f.result : x.kind === 'call' ? `place ${x.depth - 1}` : '']));
  setHtml(S.tree, `<svg width="${Math.max(W, L.width)}" height="${f.depth * row + node + PAD}">${edges.join('')}</svg>${
    look.side ? [...rows].map(([d, text]) => `<span class="pm-level" style="left:${dx - look.side}px;top:${PAD + d * row}px;font-size:${look.font - 2}px">${esc(text)}</span>`).join('') : ''}${
    nodes.map((x) => `<button type="button" class="pm-node pm-node-${x.kind} pm-is-${x.state}" data-key="${x.key}" data-step="${x.step}" title="${esc(`${x.title} — click to jump to it`)}" style="left:${at.get(x.key).x - x.w / 2}px;top:${at.get(x.key).y}px;width:${x.w}px;font-size:${look.font}px${x.hue >= 0 ? `;--pm-color:${color(x)}` : ''}">${label(x)}${x.count ? ` ✓${x.count}` : ''}</button>`).join('')}`);
}

// A copy of the list goes down to the result.
function flyCopy(v, S, f, { forward, newStep, ms }) {
  const to = f.fly !== null && forward && newStep && ms ? S.tree.querySelector(`[data-key="o${f.fly}"]`) : null;
  if (!to) return;
  const base = v.track.getBoundingClientRect(), a = S.list.getBoundingClientRect(), b = to.getBoundingClientRect(), ghost = document.createElement('div');
  ghost.className = 'pm-copy';
  ghost.textContent = to.textContent;
  v.track.append(ghost);
  const way = [{ x: a.left + a.width / 2 - base.left, y: TOP + BOX / 2 }, { x: b.left + b.width / 2 - base.left, y: b.top + b.height / 2 - base.top }];
  const fly = ghost.animate(way.map((p) => ({ transform: `${move(p)} translate(-50%, -50%)` })), { duration: ms * 1.5, easing: 'ease-in' });
  fly.onfinish = fly.oncancel = () => ghost.remove();
  v.flights.push(fly);
}

export default {
  facts,
  cls: 'pm-pane',
  legend: [['pm-sw-filled', 'filled place'], ['pm-sw-now', 'place to fill'], ['pm-sw-choose', 'choose'], ['pm-sw-undo', 'undo'], ['pm-sw-open', 'open calls'], ['pm-sw-todo', 'still to come'], ['pm-sw-skip', 'skipped']],
  header: (f) => `<span class="tp-arr">${esc(f.name)} = ${esc(f.held)}</span>${f.markers.map((m) => `<span class="tp-ptr">${esc(m.name)} = ${esc(m.value)}</span>`).join('')}`,
  counters: (f) => [`orders <b>${f.found}</b> of ${f.total}`],
  draw(v, f, fr) {
    const S = stageOf(v);
    v.track.classList.toggle('pm-side', v.body.clientHeight < LOW && v.body.clientWidth >= 480);
    drawList(v, S, f, fr);
    drawTree(S, f);
    flyCopy(v, S, f, fr);
  },
};
