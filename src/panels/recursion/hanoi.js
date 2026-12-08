/* ═══════════════ Tower of Hanoi mode (2026-12-08 tower of hanoi design) ═══════════════
   What Tower of Hanoi draws in the recursion pane (recursions.js has the contract),
   from the frames of hanoiFacts.js:
   - three pegs and their disks; a disk that moves is lifted, carried over and put
     down (Q1);
   - the running call's job: which peg is its source, helper and target, the disks it
     must move (the others fade) and a dashed outline where they must end up (Q2);
   - a cell per move, in its disk's colour, those of the running call underlined (Q4).
   The calls and their plans are the pane's rows (Q3). */

import { setHtml, esc } from '../kits/graphDraw.js';
import * as facts from './hanoiFacts.js';

const LABELS = 38;   // under the pegs: a name and a role (px)
const COLORS = ['#60a5fa', '#a78bfa', '#f472b6', '#2dd4bf', '#fb923c', '#facc15', '#818cf8', '#a3e635', '#22d3ee', '#e879f9', '#fda4af', '#d1d5db'];

function stageOf(v) {
  if (v.hanoi) return v.hanoi;
  v.track.innerHTML = '<div class="hn-board"><div class="hn-back"></div></div><div class="hn-moves"></div>';
  const [board, moves] = v.track.children;
  v.hanoi = { board, moves, back: board.firstChild, disks: new Map(), roles: new Map() };
  return v.hanoi;
}

// The element for a key, made when it is new.
function elFor(map, key, cls, parent) {
  if (!map.has(key)) {
    const el = document.createElement('div');
    el.className = cls;
    parent.append(el);
    map.set(key, { el, at: null });
  }
  return map.get(key);
}
function dropStale(map, keys) {
  for (const [key, { el }] of map) if (!keys.includes(key)) { el.remove(); map.delete(key); }
}

const move = (p) => `translate(${p.x}px, ${p.y}px)`;

function draw(v, f, { forward, newStep, ms }) {
  const S = stageOf(v), W = S.board.clientWidth, H = S.board.clientHeight, m = f.disks.length;
  // A row per disk, and one above them for the disk in the air.
  const row = Math.max(9, Math.min(44, (H - LABELS - 6) / (Math.max(m, 3) + 1.4)));
  const rod = row * (Math.max(m, 3) + 0.3), floor = Math.round(H - LABELS - Math.max(0, (H - LABELS - 6 - rod - row) / 2));
  const col = Math.min(W / f.pegs.length, 380), side = (W - col * f.pegs.length) / 2, mid = (k) => side + col * (k + 0.5), sky = Math.round(floor - rod - row - 2);
  const max = Math.min(col - 14, 300), min = Math.min(44, max * 0.4);
  const width = (disk) => Math.round(min + (max - min) * (m > 1 ? f.disks.indexOf(disk) / (m - 1) : 0.5));
  const color = (disk) => COLORS[f.disks.indexOf(disk) % COLORS.length];
  const spot = (disk, peg, y) => ({ x: Math.round(mid(peg) - width(disk) / 2), y: Math.round(y) });
  const level = (k) => floor - (k + 1) * row;

  setHtml(S.back, `<i class="hn-floor" style="left:${side + 8}px;right:${side + 8}px;top:${floor}px"></i>${f.pegs.map((p, k) =>
    `<i class="hn-rod" style="left:${mid(k) - 3}px;top:${floor - rod}px;height:${rod}px"></i><b class="hn-name" style="left:${side + col * k}px;width:${col}px;top:${floor + 5}px">${esc(p.name)}</b>`).join('')}${f.goal.map((g) => {
    const at = spot(g.disk, g.peg, level(g.k));
    return `<i class="hn-goal" style="left:${at.x}px;top:${at.y}px;width:${width(g.disk)}px;height:${row - 2}px;border-color:${color(g.disk)}"></i>`;
  }).join('')}`);

  const places = new Map(f.pegs.flatMap((p, peg) => p.disks.map((disk, k) => [disk, spot(disk, peg, level(k))])));
  if (f.air) places.set(f.air.disk, spot(f.air.disk, f.air.peg, sky));
  dropStale(S.disks, [...places.keys()]);
  for (const [disk, to] of places) {
    const d = elFor(S.disks, disk, 'hn-disk', S.board), from = d.at;
    d.at = to;
    d.el.textContent = disk;
    d.el.className = `hn-disk${f.dim.includes(disk) ? ' hn-dim' : ''}${f.bad.includes(disk) ? ' hn-bad' : ''}`;
    d.el.style.cssText = `width:${width(disk)}px;height:${row - 2}px;line-height:${row - 2}px;--hn-color:${color(disk)};transform:${move(to)}`;
    if (!from || !forward || !newStep || !ms || (from.x === to.x && from.y === to.y)) continue;
    // Up, across, down.
    const path = [from, ...(from.x === to.x ? [] : [...(from.y === sky ? [] : [{ x: from.x, y: sky }]), { x: to.x, y: sky }]), to];
    v.flights.push(d.el.animate(path.map((p) => ({ transform: move(p) })), { duration: ms * 1.5, easing: 'ease-in-out' }));
  }

  dropStale(S.roles, f.roles.map((r) => r.role));
  f.roles.forEach((r, k) => {
    const { el } = elFor(S.roles, r.role, `hn-role hn-role-${r.role}`, S.board);
    const under = f.roles.slice(0, k).filter((x) => x.peg === r.peg).length;   // two on one peg
    el.textContent = r.name;
    el.style.cssText = `left:${mid(r.peg)}px;top:${floor + 22 + under * 16}px`;
  });

  setHtml(S.moves, f.cells ? `<span class="bfs-qlabel">moves</span>${f.cells.map((c) => {
    const cls = `hn-move${c.mine ? ' hn-mine' : ''}${c.now ? ' hn-now' : ''}`;
    return c.disk === null ? `<span class="${cls}"></span>` : `<button type="button" class="${cls}" data-step="${c.step}" title="${c.title} — click to jump to it" style="background:${color(c.disk)}">${c.disk}</button>`;
  }).join('')}` : '');
}

export default {
  facts,
  cls: 'hn-pane',
  legend: [['hn-sw-job', 'this call must move it'], ['hn-sw-goal', 'where it must end up'], ['hn-sw-dim', 'left alone by this call'], ['hn-sw-mine', 'moves of this call'], ['hn-sw-bad', 'against the rules']],
  header: (f) => `<span class="tp-arr">${f.n} ${f.n === 1 ? 'disk' : 'disks'}</span><span class="tp-ptr">${f.trip}</span>`,
  counters: (f) => [`moves <b>${f.made}</b> ${f.made > f.fewest ? `(fewest ${f.fewest})` : `of ${f.fewest}`}`],
  draw,
};
