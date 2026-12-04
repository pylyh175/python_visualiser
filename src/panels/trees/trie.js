/* ═══════════════ Trie pane (2026-11-30 trie design) ═══════════════
   Draws the view model of panels/trieFacts.js:
   - the word cursor row (letters done / current / failing) and the slot strip
     of the active node (26 cells, the `index` cell lit) above the tree (Q5,
     Q6, Q21);
   - each trie top-down, labelled by its variable name: nodes show the letter
     that leads to them, word ends get a double ring and their word, children
     in slot order a → z (Q4, Q7);
   - a node being built and a missing child drawn in place (Q12, Q13); a
     pruned node held for one step, then the tree glides closed (Q16, Q18);
   - the rules strip, chain, counters, call stack, result chips (Q8–Q11, Q15). */

import { state } from '../../state.js';
import { els } from '../../dom.js';
import { escapeHtml } from '../../utils.js';
import { setCaption, setLegend, showMessage, flash, animMs } from '../kits/pointerKit.js';
import { hideOutTabsAll } from '../kits/shared.js';
import { vizScale } from '../../viewportClass.js';
import { analyse, frameAt, trieFound } from './trieFacts.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const R = 14;
const NW = 34;
const GAP = 8;
const LEVEL_H = 54;
const PAD = 14;
const TOP = 52;
const TRIE_GAP = 48;

let cache = { steps: null, facts: null };
function facts() {
  if (cache.steps !== state.steps) cache = { steps: state.steps, facts: analyse(state.steps) };
  return cache.facts;
}
export function trieVizFound() {
  return state.steps.length > 0 && trieFound(facts());
}

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

function ensureView(body) {
  const old = body._trView;
  if (old && body.contains(old.svg)) return old;
  body.innerHTML = `
    <div class="tp-strip bst-strip"></div>
    <div class="tp-caption" aria-live="polite"></div>
    <div class="rb-rules" hidden></div>
    <div class="tr-row tr-word"></div>
    <div class="tr-row tr-slots"></div>
    <div class="bst-main">
      <div class="bst-scroll">
        <svg class="bst-svg tr-svg" xmlns="${SVGNS}"><g class="tr-back"></g><g class="tr-edges"></g><g class="tr-nodes"></g><g class="tr-tags"></g></svg>
      </div>
      <div class="rt-stack bst-stack"></div>
    </div>
    <div class="bst-result" hidden></div>
    <div class="tp-legend"></div>`;
  const q = (s) => body.querySelector(s);
  const v = {
    body, strip: q('.bst-strip'), caption: q('.tp-caption'), rules: q('.rb-rules'), word: q('.tr-word'), slots: q('.tr-slots'),
    main: q('.bst-main'), scroll: q('.bst-scroll'), svg: q('.tr-svg'), gBack: q('.tr-back'), gEdges: q('.tr-edges'), gNodes: q('.tr-nodes'), gTags: q('.tr-tags'),
    stack: q('.bst-stack'), result: q('.bst-result'), legend: q('.tp-legend'),
    nodeEls: new Map(), edgeEls: new Map(), tagEls: new Map(), lastStep: -1, stepsRef: null, legendHtml: null,
  };
  if (typeof ResizeObserver !== 'undefined') {
    v.ro = new ResizeObserver(() => {
      const w = v.body.clientWidth;
      if (!w || w === v.lastW) return;
      v.lastW = w;
      v.main.classList.toggle('bst-narrow', w < 700);
      if (v.lastModel) draw(v, v.lastModel, 0);
    });
    v.ro.observe(body);
  }
  body._trView = v;
  return v;
}

// ── layout: subtrees side by side, each parent centred over its children ──
function layout(out) {
  const widths = new Map();
  const width = (o, d = 0) => {
    if (widths.has(o)) return widths.get(o);
    const ks = d < 60 ? out.kids.get(o) || [] : [];
    const w = ks.length ? Math.max(NW, ks.reduce((s, k) => s + width(k, d + 1), 0) + GAP * (ks.length - 1)) : NW;
    widths.set(o, w);
    return w;
  };
  const pos = new Map();
  let depthMax = 0;
  const place = (o, x, y, d) => {
    const w = width(o);
    pos.set(o, { x: x + w / 2, y, d });
    depthMax = Math.max(depthMax, d);
    const ks = d < 60 ? out.kids.get(o) || [] : [];
    const tw = ks.reduce((s, k) => s + width(k), 0) + GAP * Math.max(0, ks.length - 1);
    let cx = x + (w - tw) / 2;
    for (const k of ks) { place(k, cx, y + LEVEL_H, d + 1); cx += width(k) + GAP; }
  };
  const boxes = [];
  let x0 = PAD;
  for (const t of out.tries) {
    const w = Math.max(width(t.root), 120);
    place(t.root, x0 + (w - width(t.root)) / 2, TOP, 0);
    boxes.push({ oid: t.oid, x0, x1: x0 + w, name: t.name, root: t.root });
    x0 += w + TRIE_GAP;
  }
  return { pos, boxes, width: Math.max(x0 - TRIE_GAP + PAD, 260), height: TOP + depthMax * LEVEL_H + R + 44 };
}

// Fit the width, and the height too so the whole trie stays in view (never below 0.6).
function fitScale(v, w, hgt) {
  const vp = state.viewport || { device: 'laptop' };
  const base = vizScale(vp.device);
  const aw = v.scroll.clientWidth - 4, ah = v.scroll.clientHeight - 4;
  if (aw <= 0) return base;
  return Math.max(0.6, Math.min(base, aw / w, ah > 40 ? ah / hgt : base));
}

const appear = (el, tr) => {
  el.style.transition = 'none';
  el.style.opacity = '0';
  el.style.transform = tr;
  void el.getBoundingClientRect();
  el.style.transition = '';
};
const fade = (el, map, k, ms) => {
  el.classList.add('tr-fading');
  el.style.opacity = '0';
  setTimeout(() => { if (el.classList.contains('tr-fading')) { el.remove(); if (map.get(k) === el) map.delete(k); } }, ms + 60);
};
const setPath = (el, d) => { el.setAttribute('d', d); el.style.d = `path("${d}")`; };

function draw(v, out, ms) {
  const L = layout(out);
  const { pos } = L;
  const scale = fitScale(v, L.width, L.height);
  v.svg.setAttribute('viewBox', `0 0 ${L.width} ${L.height}`);
  v.svg.setAttribute('width', Math.ceil(L.width * scale));
  v.svg.setAttribute('height', Math.ceil(L.height * scale));
  v.scaleNow = scale;
  const G = out.nodes;
  const ghosts = new Map(out.ghosts.map((g) => [g.id, g.kind]));

  // Trie labels.
  v.gBack.innerHTML = '';
  for (const b of L.boxes) {
    const t = out.tries.find((x) => x.oid === b.oid);
    const lab = svgEl('text', { class: 'tr-trie-name', x: b.x0, y: 14 });
    lab.textContent = `${b.name}  ·  ${t.snap.countName || 'words'} ${t.snap.count ?? ''}`;
    v.gBack.appendChild(lab);
  }

  // Nodes.
  const seenN = new Set();
  const all = [];
  const walk = (o, d) => { all.push(o); if (d < 60) for (const k of out.kids.get(o) || []) walk(k, d + 1); };
  for (const t of out.tries) walk(t.root, 0);
  const roots = new Set(out.tries.map((t) => t.root));
  for (const o of all) {
    const p = pos.get(o);
    if (!p) continue;
    seenN.add(o);
    let g = v.nodeEls.get(o);
    if (!g || g.classList.contains('tr-fading')) {
      if (g) g.remove();
      g = svgEl('g', { class: 'tr-node' });
      g.appendChild(svgEl('circle', { class: 'tr-circle', r: R }));
      g.appendChild(svgEl('circle', { class: 'tr-ring', r: R - 4 }));
      g.appendChild(svgEl('text', { class: 'tr-letter', y: 4.5, 'text-anchor': 'middle' }));
      g.appendChild(svgEl('text', { class: 'tr-wordlab', y: R + 12, 'text-anchor': 'middle' }));
      v.gNodes.appendChild(g);
      v.nodeEls.set(o, g);
      appear(g, `translate(${p.x}px, ${p.y}px)`);
    }
    const kind = ghosts.get(o);
    const n = G.get(o);
    const m = out.marks.get(o);
    const isEnd = !kind && n && n.end;
    g.setAttribute('class', `tr-node${m ? ` tr-${m}` : ''}${isEnd ? ' tr-end' : ''}${roots.has(o) ? ' tr-root' : ''}${kind === 'missing' ? ' tr-ghost' : ''}`);
    g.querySelector('.tr-letter').textContent = roots.has(o) ? '""' : out.labels.get(o) || '?';
    g.querySelector('.tr-wordlab').textContent = isEnd ? `"${out.words.get(o) ?? ''}"` : kind === 'missing' ? 'None' : '';
    g.style.opacity = '';
    g.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
  for (const [k, g] of v.nodeEls) if (!seenN.has(k) && !g.classList.contains('tr-fading')) fade(g, v.nodeEls, k, ms);

  // Edges.
  const seenE = new Set();
  const lit = (o) => ['active', 'path'].includes(out.marks.get(o));
  for (const o of all) {
    const p = pos.get(o);
    for (const c of out.kids.get(o) || []) {
      const qn = pos.get(c);
      if (!p || !qn) continue;
      const k = `${o}>${c}`;
      seenE.add(k);
      let el = v.edgeEls.get(k);
      if (!el) { el = svgEl('path'); v.gEdges.appendChild(el); v.edgeEls.set(k, el); }
      const gk = ghosts.get(c);
      const m = out.edges.get(k);
      const cls = gk === 'missing' ? ' tr-edge-ghost' : gk === 'new' || out.marks.get(c) === 'new' ? ' tr-edge-new' : m === 'cut' ? ' tr-edge-cut' : lit(o) && lit(c) ? ' tr-edge-path' : out.marks.get(c) === 'dim' ? ' tr-edge-dim' : '';
      el.setAttribute('class', `tr-edge${cls}`);
      setPath(el, `M ${p.x} ${p.y + R} L ${qn.x} ${qn.y - R}`);
    }
  }
  for (const [k, el] of v.edgeEls) if (!seenE.has(k)) { el.remove(); v.edgeEls.delete(k); }

  // Tags: root above, locals below (stacked under the word label).
  const seenT = new Set();
  const rows = new Map();
  const tagAt = (id, text, cls, x, y) => {
    seenT.add(id);
    let el = v.tagEls.get(id);
    if (!el) { el = svgEl('text', { 'text-anchor': 'middle' }); v.gTags.appendChild(el); v.tagEls.set(id, el); appear(el, `translate(${x}px, ${y}px)`); }
    el.setAttribute('class', cls);
    el.textContent = text;
    el.style.opacity = '1';
    el.style.transform = `translate(${x}px, ${y}px)`;
  };
  for (const t of out.tries) {
    const p = pos.get(t.root);
    if (p) tagAt(`root:${t.oid}`, `${t.snap.rootName} ▼`, 'bst-tag tr-tag-root', p.x, p.y - R - 7);
  }
  for (const tg of out.tags) {
    const p = pos.get(tg.target);
    if (!p) continue;
    const r = rows.get(tg.target) || 0;
    rows.set(tg.target, r + 1);
    const base = G.get(tg.target) && G.get(tg.target).end ? 24 : 13;
    tagAt(`t:${tg.name}`, r ? tg.name : `▲ ${tg.name}`, `bst-tag${r === 0 ? ' bst-tag-cur' : ''}`, p.x, p.y + R + base + r * 11);
  }
  for (const [k, el] of v.tagEls) if (!seenT.has(k)) { el.remove(); v.tagEls.delete(k); }
  return L;
}

function keepInView(v, out, L, ms) {
  const act = [...out.marks].find(([, m]) => m === 'active' || m === 'new' || m === 'ghost');
  const p = act ? L.pos.get(act[0]) : null;
  if (!p) return;
  const sc = v.scroll, s = v.scaleNow || 1;
  const vw = sc.clientWidth, vh = sc.clientHeight;
  if (!vw || !vh) return;
  const sr = sc.getBoundingClientRect(), gr = v.svg.getBoundingClientRect();
  const ox = gr.left - sr.left + sc.scrollLeft, oy = gr.top - sr.top + sc.scrollTop;
  const x1 = (p.x - 60) * s + ox, x2 = (p.x + 60) * s + ox, y1 = (p.y - 50) * s + oy, y2 = (p.y + 60) * s + oy;
  let left = sc.scrollLeft, top = sc.scrollTop;
  if (x1 < left || x2 > left + vw) left = Math.max(0, (x1 + x2) / 2 - vw / 2);
  if (y1 < top || y2 > top + vh) top = Math.max(0, (y1 + y2) / 2 - vh / 2);
  if (left !== sc.scrollLeft || top !== sc.scrollTop) sc.scrollTo({ left, top, behavior: ms > 0 ? 'smooth' : 'auto' });
}

function rowsHtml(out) {
  const w = out.wordRow;
  const wordH = w
    ? `<span class="tr-row-label">${escapeHtml(w.label)}</span><span class="tr-letters">${w.letters.length ? w.letters.map((l) => `<span class="tr-ch${l.st ? ` tr-ch-${l.st}` : ''}">${escapeHtml(l.ch)}</span>`).join('') : '<span class="tp-cap-muted">"" (empty)</span>'}</span>`
    : '<span class="tr-row-label tp-cap-muted">word</span><span class="tp-cap-muted">—</span>';
  const s = out.slotRow;
  let slotH = '<span class="tr-row-label tp-cap-muted">children</span><span class="tp-cap-muted">—</span>';
  if (s) {
    const cells = s.cells.map((c, j) => `<span class="tr-cell${c.oid ? ' tr-cell-full' : ''}${c.lit ? ' tr-cell-lit' : ''}" title="${s.mode === 'list' ? `slot ${j}: ` : ''}${escapeHtml(c.letter)}${c.oid ? '' : ' (None)'}">${s.mode === 'list' ? `<small>${j}</small>` : ''}<b>${escapeHtml(c.letter)}</b></span>`).join('');
    slotH = `<span class="tr-row-label">${escapeHtml(s.label === 'root' ? 'root' : s.label)}.children</span><span class="tr-cells">${cells || '<span class="tp-cap-muted">{} (no children)</span>'}</span>`;
  }
  return { wordH, slotH };
}

export function renderTriePanel() {
  if (!state.steps.length) { hideOutTabsAll(state.dsaMode); return; }
  const F = facts();
  const first = trieFound(F) ? F.tables[0].first : -1;
  els.outTabs.hidden = false;
  els.outTitle.hidden = true;
  els.tabTrie.hidden = false;
  if (!state.userTab && !state.trieAnnounced && first >= 0 && state.idx >= first) {
    state.trieAnnounced = true;
    state.outTab = 'trie';
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  els.tabTrie.classList.toggle('active', state.outTab === 'trie');
  els.output.hidden = state.outTab !== 'out';
  els.trieBody.hidden = state.outTab !== 'trie';
  if (state.outTab !== 'trie') return;

  const body = els.trieBody;
  if (first < 0 || state.idx < first) {
    if (body._trView && body._trView.ro) body._trView.ro.disconnect();
    body._trView = null;
    showMessage(body, first < 0 ? 'No trie found — needs a class with root, and nodes with children and an end-of-word flag.' : 'The trie has not been created yet.', 'Use Prev/Next to navigate.');
    return;
  }
  const v = ensureView(body);
  const sameRun = v.stepsRef === state.steps;
  if (!sameRun) {
    for (const g of [v.gBack, v.gEdges, v.gNodes, v.gTags]) g.innerHTML = '';
    v.nodeEls.clear(); v.edgeEls.clear(); v.tagEls.clear();
  }
  const newStep = !sameRun || state.idx !== v.lastStep;
  v.stepsRef = state.steps;
  v.lastStep = state.idx;
  const ms = animMs();
  body.style.setProperty('--tp-anim', `${ms}ms`);
  v.svg.style.setProperty('--tp-anim', `${ms}ms`);

  const out = frameAt(F, state.idx);
  v.lastModel = out;
  const c = out.counters;
  const op = out.op;
  v.strip.innerHTML = `
    <span class="tp-arr">Trie</span>
    ${op ? `<span class="tp-ptr${op.live ? '' : ' bst-op-last'}">${op.live ? '' : '<span class="tp-cap-muted">last: </span>'}${escapeHtml(op.label)}</span>` : ''}
    ${out.badge ? `<span class="tp-badge ht-badge-err">${escapeHtml(out.badge.text)}</span>` : ''}
    ${out.chain ? `<span class="tp-badge avl-badge-rot rb-chain">${out.chain.map((e) => (e.current ? `<b>${escapeHtml(e.text)}</b>` : escapeHtml(e.short))).join(' → ')}</span>` : ''}
    ${c ? `<span class="bst-counters">${escapeHtml(c.sizeName)} <b>${c.size}</b>${c.extra.map(([k, n]) => `<span class="rt-dot">·</span>${escapeHtml(k)} <b>${escapeHtml(String(n))}</b>`).join('')}</span>` : ''}`;
  setCaption(v, out.caption);
  v.rules.hidden = !out.rules;
  if (out.rules) {
    const rh = out.rules.paused
      ? '<span class="rb-rule rb-rule-paused">rules paused while a node is pruned</span>'
      : out.rules.items.map((x) => `<span class="rb-rule ${x.ok ? 'rb-rule-ok' : 'rb-rule-bad'}">${x.ok ? '✓' : '✗'} rule ${x.n}: ${escapeHtml(x.text)}</span>`).join('');
    if (v.rules._html !== rh) { v.rules.innerHTML = rh; v.rules._html = rh; }
  }
  const { wordH, slotH } = rowsHtml(out);
  if (v.word._html !== wordH) { v.word.innerHTML = wordH; v.word._html = wordH; }
  if (v.slots._html !== slotH) { v.slots.innerHTML = slotH; v.slots._html = slotH; }

  if (out.struct && out.tries.length) {
    const L = draw(v, out, ms);
    if (newStep) {
      for (const [o, cls] of out.flashes) { const g = v.nodeEls.get(o); if (g) flash(g, cls); }
      keepInView(v, out, L, ms);
    }
  }

  const rows = out.stack.map((f) => `<div class="rt-fr${f.ret !== null ? ' rt-fr-ret' : f.active ? ' rt-fr-active' : ''}" title="${escapeHtml(f.label)}">${escapeHtml(f.label)}${f.ret !== null ? `<span class="rt-fr-val">→ ${escapeHtml(f.ret)}</span>` : ''}</div>`);
  const sh = `<div class="rt-stack-title">call stack</div>${rows.length ? rows.join('') : '<div class="bst-stack-empty">(no trie method running)</div>'}`;
  if (v.stack._html !== sh) { v.stack.innerHTML = sh; v.stack._html = sh; }

  v.result.hidden = !out.collect;
  if (out.collect) {
    const col = out.collect;
    const chips = col.items.map((wd, n) => `<span class="bst-chip${col.fresh && n === col.items.length - 1 ? ' bst-chip-new' : ''}">${escapeHtml(wd)}</span>`).join(' ');
    const rh = `<span class="bst-result-name">${escapeHtml(col.name)} =</span> [${chips}]`;
    if (v.result._html !== rh) { v.result.innerHTML = rh; v.result._html = rh; }
  }

  setLegend(v, [
    ['bst-sw-active', 'current node'],
    ['tr-sw-path', 'path walked from the root'],
    ['tr-sw-end', 'word end (is_end_of_word)'],
    ['tr-sw-new', 'node just made'],
    ['tr-sw-ghost', 'missing child (None)'],
    ['tr-sw-prune', 'pruned: no word needs it'],
    ['bst-sw-err', 'rule broken'],
  ]);
}
