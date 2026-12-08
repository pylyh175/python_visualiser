/* ═══════════════ Graph drawing kit (2026-12-04 BFS / DFS / Dijkstra designs) ═══════════════
   The SVG graph shared by every graph mode (graphs/graphs.js): vertices at fixed column /
   row slots ("not reached" ones apart), arrows always, opposite pairs and
   non-adjacent columns curved, self-loops as loops, weight labels, d= or d/f
   badges, a start ring, − / Fit / + zoom, a table-only view for big graphs,
   and click-to-jump. Nothing here knows a mode: each passes an options object G:

     colLabel    optional: (c, out) → text of column c's label (none: no labels)
     narrow      optional: pane width under which the table goes below (default 760)
     restLabel   optional: label of the area apart (default "not reached")
     colNote     (out) → the note under the labels ("columns: …")
     badgeText   (value) → text of a vertex badge
     vertexTitle (vertex, out) → hover text
     jumpVertex  (out, oid) → step to jump to on a vertex click, or undefined
     jumpEdge    (out, eid) → step to jump to on an edge click, or undefined
     clicks      optional: the same for what the mode draws around the graph,
                 { selector: (out, element) → step }
     undirected  optional: edges are plain lines; out.twin (eid → eid) names the
                 second half of each edge, which is not drawn
     routeAround optional: arrows are straight unless a vertex is in the way
                 (or the opposite arrow exists), and then bend away from it;
                 without it, every arrow that skips a column curves
     pipes       optional: out.pipes (eid → { width, inside, cls }) draws a pipe
                 under an edge, and what flows inside it
     loopAside   optional: a self-loop goes where no other arrow is (always so
                 when undirected); without it, on top of its vertex

   The frame `out` gives model, layout, textOnly, states (oid → state; class
   bfs-<state>), edgeMarks (eid → mark; classes bfs-edge-<mark>, bfs-head-<mark>
   on its arrowhead, bfs-w-<mark> on its weight), badges,
   startOid or startOids, dimCols, halos [{oids, edges, cls}] (glows behind them),
   path {oids, walk}, against (optional: the edges drawn with the arrowhead at
   their start) and vclass (oid → extra classes). graphs/graphPane.js fills in everything around the graph. */

import { state } from '../../state.js';
import { escapeHtml } from '../../utils.js';
import { vizScale } from '../../viewportClass.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const R = 17;          // vertex radius
const COL_W = 112;
const ROW_H = 76;
const PAD = 34;
const TOP = 72;        // room for the column labels and a self-loop on the first row
const TOP_BARE = 30;   // the same without column labels
const REST_GAP = 36;   // extra space before the "not reached" column
const NARROW = 760;

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
export const esc = (x) => escapeHtml(String(x));
export const pyVal = (x) => (x === null || x === undefined ? 'None' : x === true ? 'True' : x === false ? 'False' : String(x));
// innerHTML only when it changed (keeps transitions and hover state).
export function setHtml(el, html) {
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
}

// Header counters: vertices, and edges (an undirected one counts once).
export const sizeOf = (out) => [`V <b>${out.model.verts.length}</b>`, `E <b>${out.model.verts.reduce((n, x) => n + x.edges.length, 0) - (out.twin ? out.twin.size : 0)}</b>`];
// A jumpVertex: to the step in out.jumps[a], or if already there to the one in out.jumps[z].
export const jumpBetween = (a, z) => (out, oid) => {
  if (!out.jumps) return undefined;
  const p = out.jumps[a].get(oid), q = out.jumps[z].get(oid);
  return p !== undefined && state.idx !== p ? p : q;
};
const goto = (step) => { if (step !== null && step !== undefined) document.dispatchEvent(new CustomEvent('viz:goto', { detail: step })); };

// The arrowhead for an edge mark, made when first needed. Its colour is the
// CSS of .bfs-head-<mark>, or else .bfs-head.
function headUrl(v, mark = 'plain') {
  const id = `${v.body.id}Arrow-${mark}`;
  if (!v.heads.has(id)) {
    const m = svgEl('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerUnits: 'userSpaceOnUse', markerWidth: 10, markerHeight: 10, orient: 'auto-start-reverse' });
    m.appendChild(svgEl('path', { d: 'M0 0 L10 5 L0 10 z', class: `bfs-head bfs-head-${mark}` }));
    v.svg.querySelector('defs').appendChild(m);
    v.heads.add(id);
  }
  return `url(#${id})`;
}

export function graphView(body, G) {
  const old = body._graphView;
  if (old && body.contains(old.svg)) return old;
  body.innerHTML = `
    <div class="tp-strip bst-strip"></div>
    <div class="tp-caption" aria-live="polite"></div>
    <div class="rb-rules" hidden></div>
    <div class="bfs-banner" role="alert" hidden></div>
    <div class="bfs-queue"></div>
    <div class="bst-main">
      <div class="st-treebox bfs-graphbox">
        <div class="st-zoom" role="group" aria-label="Zoom the graph">
          <button type="button" data-z="out" aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" data-z="fit" aria-label="Fit the whole graph" title="Fit the whole graph">Fit</button>
          <button type="button" data-z="in" aria-label="Zoom in" title="Zoom in">+</button>
        </div>
        <div class="bst-scroll">
          <svg class="bst-svg bfs-svg" xmlns="${SVGNS}">
            <defs></defs>
            <g class="bfs-g-cols"></g><g class="bfs-g-halo"></g><g class="bfs-g-edges"></g><g class="bfs-g-labels"></g><g class="bfs-g-verts"></g>
          </svg>
        </div>
        <div class="bfs-textonly" hidden></div>
      </div>
      <div class="bfs-side"></div>
    </div>
    <div class="tp-legend"></div>`;
  const q = (s) => body.querySelector(s);
  const v = {
    G, body, strip: q('.bst-strip'), caption: q('.tp-caption'), rules: q('.rb-rules'), banner: q('.bfs-banner'), queue: q('.bfs-queue'),
    main: q('.bst-main'), scroll: q('.bst-scroll'), svg: q('.bfs-svg'), gCols: q('.bfs-g-cols'), gHalo: q('.bfs-g-halo'), gEdges: q('.bfs-g-edges'),
    gLabels: q('.bfs-g-labels'), gVerts: q('.bfs-g-verts'), zoomBox: q('.st-zoom'), textOnly: q('.bfs-textonly'),
    side: q('.bfs-side'), legend: q('.tp-legend'), vertEls: new Map(), edgeEls: new Map(), labelEls: new Map(), pipeEls: new Map(), heads: new Set(),
    zoom: null, fit: null, fitKey: '', stepsRef: null, lastModel: null,
  };
  if (G.pipes) v.gPipes = v.svg.insertBefore(svgEl('g'), v.gEdges);
  if (typeof ResizeObserver !== 'undefined') {
    v.ro = new ResizeObserver(() => {
      const w = v.body.clientWidth, hgt = v.body.clientHeight;
      if (!w || (w === v.lastW && hgt === v.lastH)) return;
      v.lastW = w; v.lastH = hgt;
      v.main.classList.toggle('bst-narrow', w < (G.narrow || NARROW));
      if (v.lastModel) drawGraph(v, v.lastModel);
    });
    v.ro.observe(body);
  }
  // − / Fit / +: ×1.25 a click within 0.5–2; kept until Fit or a new run.
  v.zoomBox.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !v.lastModel) return;
    const z = btn.dataset.z;
    v.zoom = z === 'fit' ? null : Math.min(2, Math.max(0.5, (v.scaleNow || 1) * (z === 'in' ? 1.25 : 0.8)));
    drawGraph(v, v.lastModel);
  });
  v.svg.addEventListener('click', (e) => {
    const out = v.lastModel;
    if (!out) return;
    const vg = e.target.closest('[data-oid]');
    const eg = e.target.closest('[data-eid]');
    goto(vg ? G.jumpVertex(out, vg.dataset.oid) : eg ? G.jumpEdge(out, eg.dataset.eid) : undefined);
  });
  for (const el of [v.queue, v.side]) el.addEventListener('click', (e) => {
    const [sel, to] = Object.entries(G.clicks || {}).find(([s]) => e.target.closest(s)) || [];
    if (sel && v.lastModel) goto(to(v.lastModel, e.target.closest(sel)));
  });
  body._graphView = v;
  return v;
}

// Drop the view (no graph to show): the pane prints a message instead.
export function dropGraphView(body) {
  if (body._graphView && body._graphView.ro) body._graphView.ro.disconnect();
  body._graphView = null;
}

// A new program run: forget the drawn elements and the zoom.
export function resetGraphView(v, steps) {
  if (v.stepsRef === steps) return;
  v.gEdges.innerHTML = ''; v.gLabels.innerHTML = ''; v.gVerts.innerHTML = '';
  v.edgeEls.clear(); v.vertEls.clear(); v.labelEls.clear();
  if (v.gPipes) { v.gPipes.innerHTML = ''; v.pipeEls.clear(); }
  v.zoom = null; v.fit = null; v.gCols._html = null; v.gHalo._html = null;
  v.stepsRef = steps;
}

// Pixel position of each vertex: fixed per program run.
function place(L, top = TOP) {
  const pos = new Map();
  let W = 0, H = 0;
  for (const [oid, p] of L.pos) {
    const x = PAD + p.col * COL_W + (p.unreached ? REST_GAP : 0);
    const y = top + p.row * ROW_H + R;
    pos.set(oid, { x, y, ...p });
    W = Math.max(W, x); H = Math.max(H, y);
  }
  return { pos, W: W + PAD + 10, H: H + R + 26 };
}

function fitScale(v, W, H) {
  const vp = state.viewport || { device: 'laptop' };
  const base = vizScale(vp.device);
  const aw = v.scroll.clientWidth - 4, ah = v.scroll.clientHeight - 4;
  if (aw <= 0) return base;
  // A small graph may grow past the base scale (up to ×1.6) to fill a big pane.
  return Math.max(0.5, Math.min(Math.max(base, 1.6), aw / W, ah > 40 ? ah / H : base));
}

// Arrow from a to b: straight to the next column, curved otherwise (back,
// same column, long jumps, opposite pairs). Returns the path and its middle.
function edgeGeom(a, b, curved, side = 1) {
  if (a === b) {
    const { x, y } = a;
    return { d: `M ${x - 9} ${y - R + 3} C ${x - 34} ${y - R - 40}, ${x + 34} ${y - R - 40}, ${x + 9} ${y - R + 3}`, mx: x, my: y - R - 30, at: () => [x, y - R - 30] };
  }
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const off = curved ? side * Math.max(22, Math.min(64, len * 0.22)) : 0;
  const cx = (a.x + b.x) / 2 + nx * off, cy = (a.y + b.y) / 2 + ny * off;
  const toward = (p, tx, ty, r) => { const ux = tx - p.x, uy = ty - p.y, l = Math.hypot(ux, uy) || 1; return [p.x + (ux / l) * r, p.y + (uy / l) * r]; };
  const [x1, y1] = toward(a, cx, cy, R + 1);
  const [x2, y2] = toward(b, cx, cy, R + 3);
  // at(t): a point along the arrow (a weight label slides along it to dodge another).
  const at = (t) => (curved
    ? [(1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2, (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2]
    : [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  return { d: curved ? `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}` : `M ${x1} ${y1} L ${x2} ${y2}`, mx: 0.25 * x1 + 0.5 * cx + 0.25 * x2, my: 0.25 * y1 + 0.5 * cy + 0.25 * y2, at };
}

// A self-loop on the side furthest from the vertex's other edges, in and out
// (never down-right, where the badge is).
function loopGeom(P, m, vx, a) {
  const into = m.verts.filter((o) => o.edges.some((e) => e.to === vx.oid)).map((o) => o.oid);
  const dirs = [...vx.edges.map((e) => e.to), ...into].map((o) => P.pos.get(o)).filter((p) => p && p !== a).map((p) => Math.atan2(p.y - a.y, p.x - a.x));
  const gap = (t) => Math.min(Math.PI, ...dirs.map((d) => Math.abs(Math.atan2(Math.sin(t - d), Math.cos(t - d)))));
  const t = [-90, -135, -45, 135, 180, 0, 90].map((deg) => deg * Math.PI / 180).reduce((x, y) => (gap(y) > gap(x) + 0.01 ? y : x));
  const pt = (out, across) => [a.x + Math.cos(t) * out - Math.sin(t) * across, a.y + Math.sin(t) * out + Math.cos(t) * across];
  const tip = pt(R + 24, 0);
  return { d: `M ${pt(R - 3, -8).join(' ')} C ${pt(R + 34, -22).join(' ')}, ${pt(R + 34, 22).join(' ')}, ${pt(R - 3, 8).join(' ')}`, mx: tip[0], my: tip[1], at: () => tip };
}

// The vertex nearest the straight arrow a → b, if one sits on it.
function blockerOf(P, a, b) {
  let best = null, bestD = R + 12;
  for (const p of P.pos.values()) {
    if (p === a || p === b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    if (t <= 0 || t >= 1) continue;
    const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// The pipe under an edge: as wide as it can carry, and inside it what flows.
function drawPipe(v, id, d, { width, inside, cls }) {
  let g = v.pipeEls.get(id);
  if (!g) {
    g = svgEl('g');
    g.append(svgEl('path', { class: 'bfs-pipe' }), svgEl('path', { class: 'bfs-water' }));
    g.dataset.eid = id;
    v.gPipes.appendChild(g);
    v.pipeEls.set(id, g);
  }
  g.setAttribute('class', cls || '');
  [width, inside].forEach((w, k) => { g.children[k].setAttribute('d', d); g.children[k].style.strokeWidth = w; });
}

export function drawGraph(v, out) {
  const G = v.G;
  v.lastModel = out;
  const m = out.model;
  v.textOnly.hidden = !out.textOnly;
  v.scroll.hidden = !!out.textOnly;
  v.zoomBox.hidden = !!out.textOnly;
  if (out.textOnly) {
    v.textOnly.textContent = `${m.verts.length} vertices — too many to draw clearly, so the table on the side shows the traversal.`;
    return;
  }
  const P = place(out.layout, G.colLabel ? TOP : TOP_BARE);
  // The box's own size too: the table filling in changes it without resizing the pane.
  const key = `${v.body.clientWidth}x${v.body.clientHeight}x${v.scroll.clientWidth}x${v.scroll.clientHeight}${v.main.className}`;
  if (v.fitKey !== key || v.fit === null) { v.fitKey = key; v.fit = fitScale(v, P.W, P.H); }
  const scale = v.zoom ?? v.fit;
  v.scaleNow = scale;
  v.svg.setAttribute('viewBox', `0 0 ${P.W} ${P.H}`);
  v.svg.setAttribute('width', Math.ceil(P.W * scale));
  v.svg.setAttribute('height', Math.ceil(P.H * scale));
  for (const btn of v.zoomBox.children) btn.setAttribute('aria-pressed', String(btn.dataset.z === 'fit' && v.zoom === null));

  // Column labels: from the layout's start; dimmed during runs from elsewhere.
  const L = out.layout;
  const dim = out.dimCols ? ' bfs-col-dim' : '';
  const ch = [];
  if (G.colLabel) for (let c = 0; c < L.levels; c++) ch.push(`<text class="bfs-col${dim}" x="${PAD + c * COL_W}" y="14" text-anchor="middle">${esc(G.colLabel(c, out))}</text>`);
  if (L.hasRest) {
    const x = PAD + L.levels * COL_W + REST_GAP;
    ch.push(`<line class="bfs-rest-line" x1="${x - REST_GAP / 2 - COL_W / 2 + 6}" y1="4" x2="${x - REST_GAP / 2 - COL_W / 2 + 6}" y2="${P.H - 6}"/>`);
    ch.push(`<text class="bfs-col bfs-col-rest" x="${x}" y="14" text-anchor="middle">${esc(G.restLabel || 'not reached')}</text>`);
  }
  if (G.colNote) ch.push(`<text class="bfs-col-note${dim}" x="${PAD - R}" y="30">${esc(G.colNote(out))}</text>`);
  setHtml(v.gCols, ch.join(''));

  // Edges.
  const pairs = new Set();
  for (const vx of m.verts) for (const e of vx.edges) pairs.add(`${vx.oid}>${e.to}`);
  const seenE = new Set(), seenL = new Set();
  const placed = [];   // weight labels drawn so far: a new one must not sit on one
  const LABEL_T = [0.5, 0.36, 0.64, 0.26, 0.74];
  for (const vx of m.verts) {
    const a = P.pos.get(vx.oid);
    if (!a) continue;
    for (const e of vx.edges) {
      const b = P.pos.get(e.to);
      if (!b || (out.twin && out.twin.has(e.id))) continue;
      seenE.add(e.id);
      const pair = !G.undirected && pairs.has(`${e.to}>${vx.oid}`);
      let curved, side = 1;
      if (G.routeAround) {
        const block = a === b ? null : blockerOf(P, a, b);
        curved = a !== b && (pair || !!block);
        // Bend away from the vertex in the way (the left-hand normal is +1).
        if (block && !pair) side = (b.x - a.x) * (block.y - a.y) - (b.y - a.y) * (block.x - a.x) > 0 ? -1 : 1;
      } else curved = a !== b && (pair || b.col !== a.col + 1 || !!a.unreached !== !!b.unreached);
      const g = (G.undirected || G.loopAside) && a === b ? loopGeom(P, m, vx, a) : edgeGeom(a, b, curved, side);
      let path = v.edgeEls.get(e.id);
      if (!path) { path = svgEl('path'); v.gEdges.appendChild(path); v.edgeEls.set(e.id, path); }
      if (path._d !== g.d) { path.setAttribute('d', g.d); path._d = g.d; }
      const mark = out.edgeMarks.get(e.id);
      path.setAttribute('class', `bfs-edge${mark ? ` bfs-edge-${mark}` : ''}`);
      if (!G.undirected) {
        const [at, not] = out.against && out.against.has(e.id) ? ['marker-start', 'marker-end'] : ['marker-end', 'marker-start'];
        path.setAttribute(at, headUrl(v, mark));
        path.removeAttribute(not);
      }
      if (v.gPipes && out.pipes && out.pipes.has(e.id)) drawPipe(v, e.id, g.d, out.pipes.get(e.id));
      path.dataset.eid = e.id;
      if (e.w !== null && e.w !== undefined) {
        seenL.add(e.id);
        let tx = v.labelEls.get(e.id);
        if (!tx) { tx = svgEl('text', { class: 'bfs-w', 'text-anchor': 'middle' }); v.gLabels.appendChild(tx); v.labelEls.set(e.id, tx); }
        const wTxt = String(e.w);
        const clash = ([x, y]) => placed.some((q) => Math.abs(q.x - x) < (q.w + wTxt.length * 6) / 2 + 3 && Math.abs(q.y - y) < 12);
        const [lx, ly] = LABEL_T.map((t) => g.at(t)).find((pt) => !clash(pt)) || [g.mx, g.my];
        placed.push({ x: lx, y: ly, w: wTxt.length * 6 });
        tx.setAttribute('class', `bfs-w${mark ? ` bfs-w-${mark}` : ''}`);
        tx.setAttribute('x', lx); tx.setAttribute('y', ly - 3); tx.textContent = wTxt;
      }
    }
  }
  for (const [k, el] of v.edgeEls) if (!seenE.has(k)) { el.remove(); v.edgeEls.delete(k); }
  for (const [k, el] of v.pipeEls) if (!seenE.has(k)) { el.remove(); v.pipeEls.delete(k); }
  for (const [k, el] of v.labelEls) if (!seenL.has(k)) { el.remove(); v.labelEls.delete(k); }

  setHtml(v.gHalo, (out.halos || []).map((h) => `<g class="${h.cls || ''}">${h.oids.map((o) => P.pos.get(o)).filter(Boolean).map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${R + 12}"/>`).join('')}${
    h.edges.map((id) => v.edgeEls.get(id)).filter(Boolean).map((el) => `<path d="${el._d}"/>`).join('')}</g>`).join(''));

  // Vertices.
  const seenV = new Set();
  const onPath = new Set(out.path ? out.path.oids : []);
  const starts = out.startOids || new Set(out.startOid ? [out.startOid] : []);
  for (const vx of m.verts) {
    const p = P.pos.get(vx.oid);
    if (!p) continue;
    seenV.add(vx.oid);
    let g = v.vertEls.get(vx.oid);
    if (!g) {
      g = svgEl('g', { class: 'bfs-v' });
      g.appendChild(svgEl('circle', { class: 'bfs-ring', r: R + 5 }));
      g.appendChild(svgEl('circle', { class: 'bfs-dot', r: R }));
      g.appendChild(svgEl('text', { class: 'bfs-key', 'text-anchor': 'middle', y: 5 }));
      const bd = svgEl('g', { class: 'bfs-badge', transform: `translate(${R - 2}, ${R + 2})` });
      bd.appendChild(svgEl('rect', { rx: 6, ry: 6, height: 14, y: -7 }));
      bd.appendChild(svgEl('text', { 'text-anchor': 'middle', y: 4 }));
      g.appendChild(bd);
      g.appendChild(svgEl('title'));
      g.dataset.oid = vx.oid;
      g.style.opacity = '0';
      v.gVerts.appendChild(g);
      v.vertEls.set(vx.oid, g);
      void g.getBoundingClientRect();
    }
    g.style.opacity = '1';
    g.setAttribute('transform', `translate(${p.x}, ${p.y})`);
    const st = out.states.get(vx.oid) || 'plain';
    const cls = ['bfs-v', `bfs-${st}`];
    if (starts.has(vx.oid)) cls.push('bfs-start');
    if (onPath.has(vx.oid)) cls.push('bfs-onpath');
    if (out.path && out.path.walk === vx.oid) cls.push('bfs-walk');
    if (out.vclass && out.vclass.get(vx.oid)) cls.push(out.vclass.get(vx.oid));
    g.setAttribute('class', cls.join(' '));
    const [, , tk, bd, title] = g.children;
    const label = vx.key.length > 4 ? vx.key.slice(0, 4) + '…' : vx.key;
    if (tk.textContent !== label) tk.textContent = label;
    const d = out.badges.get(vx.oid);
    bd.style.display = d === undefined ? 'none' : '';
    if (d !== undefined) {
      const txt = G.badgeText(d);
      const bw = txt.length * 6 + 8;
      bd.firstChild.setAttribute('x', -bw / 2); bd.firstChild.setAttribute('width', bw);
      bd.lastChild.textContent = txt;
    }
    title.textContent = G.vertexTitle(vx, out);
  }
  for (const [k, g] of v.vertEls) if (!seenV.has(k)) { g.remove(); v.vertEls.delete(k); }
  keepInView(v, out, P, scale);
}

// Scroll the current (or path-walk) vertex into view when the graph overflows.
function keepInView(v, out, P, s) {
  const cur = [...out.states].find(([, st]) => st === 'current');
  const oid = (out.path && out.path.walk) || (cur && cur[0]);
  const p = oid && P.pos.get(oid);
  const sc = v.scroll;
  if (!p || !sc.clientWidth) return;
  const x1 = (p.x - 60) * s, x2 = (p.x + 60) * s, y1 = (p.y - 50) * s, y2 = (p.y + 50) * s;
  let left = sc.scrollLeft, top = sc.scrollTop;
  if (x1 < left || x2 > left + sc.clientWidth) left = Math.max(0, (x1 + x2) / 2 - sc.clientWidth / 2);
  if (y1 < top || y2 > top + sc.clientHeight) top = Math.max(0, (y1 + y2) / 2 - sc.clientHeight / 2);
  if (left !== sc.scrollLeft || top !== sc.scrollTop) sc.scrollTo({ left, top });
}

// Rules strip (✓ / ✗ rule n: text, or – while paused: ok null) and the error banner.
export function drawRules(v, rules, banner) {
  v.rules.hidden = !rules;
  if (rules) setHtml(v.rules, rules.map((x) => `<span class="rb-rule rb-rule-${x.ok === null ? 'paused' : x.ok ? 'ok' : 'bad'}">${x.ok === null ? '–' : x.ok ? '✓' : '✗'} rule ${x.n}: ${esc(x.text)}</span>`).join(''));
  v.banner.hidden = !banner;
  if (banner) v.banner.textContent = banner;
}
