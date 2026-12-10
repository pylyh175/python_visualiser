/* ═══════════════ BWT mode (2026-12-10 BWT design) ═══════════════
   What BWT pattern matching draws, from the frames of bwtFacts.js. The generic recursion
   pane (recursionPane.js, contract in recursions.js) draws the strip of calls, caption,
   rules and legend; this file draws its stage (Q26):
   - on top, the pattern, with pointer i moving right to left (Q3);
   - on the left, new_text above the sorted matrix M: row | SA | F … L (Q2). Its rows are
     keyed by where their suffix starts, so they slide into place on the sort (Q10, Q27);
     sp and ep mark the range, the matched prefix is framed, LF arrows run from L to F
     (Q15, Q16);
   - on the right, the card, then rank and occ, the cells read or written marked (Q4).
   Positions come from fixed sizes, not from measuring, so arrows land on their cells.
   Focus fit (2026-12-10 focus fit design): one CSS zoom for the whole stage, fitted per
   run and pane size; rank and occ are ruled grids, occ scrolls sideways when wide. */

import { esc } from '../kits/graphDraw.js';
import * as facts from './bwtFacts.js';

const RH = 22, CW = 18;              // a row of M; a character
const GUT = 56, RN = 26, SAW = 30;   // the marker gutter, the row number, the SA cell
const X0 = GUT + RN + SAW + 8;       // the left of column 0 (F)
const NTH = 42, MY = NTH + 22;       // new_text's height; the top of M
// The grids (style.css matches): a row, a cell, the name column of rank and of occ, occ's
// index row; the card, the pattern row with its margin.
const GR = 22, GC = 24, GN = 56, GON = 36, GHEAD = 32;
const CARDW = 400, CARDH = 124, PATH = 42;

const shown = (c) => (c === ' ' ? '␣' : c);
const cls = (base, tags) => [base, ...(tags || []).map((t) => `bwt-${t}`)].join(' ');
const put = (el, html) => { if (el._html !== html) { el.innerHTML = html; el._html = html; } };

function parts(v) {
  if (v.bwt) return v.bwt;
  const make = (c, tag = 'div') => { const el = document.createElement(tag); el.className = c; return el; };
  const b = {
    pat: make('bwt-pat'), stage: make('bwt-stage'), left: make('bwt-left'), scroll: make('bwt-scroll'), board: make('bwt-board'),
    nt: make('bwt-nt'), heads: make('bwt-heads'), rn: make('bwt-rn'), rows: make('bwt-rows'), blocks: make('bwt-blocks'),
    tint: make('bwt-tint'), old: make('bwt-old'), pre: make('bwt-preframe'), marks: make('bwt-marks'),
    svg: document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    right: make('bwt-right'), top: make('bwt-top'), card: make('bwt-card'), tabs: make('bwt-tabs'), oscroll: make('bwt-oscroll'),
    rowEls: new Map(), z: 1, fitKey: null, room: 0,
  };
  b.svg.setAttribute('class', 'bwt-svg');
  b.board.append(b.tint, b.old, b.nt, b.heads, b.rn, b.rows, b.pre, b.blocks, b.marks, b.svg);
  b.scroll.append(b.board);
  b.left.append(b.scroll);
  b.top.append(b.card, b.tabs);
  b.right.append(b.top, b.oscroll);
  b.stage.append(b.left, b.right);
  v.track.append(b.pat, b.stage);
  v.bwt = b;
  return b;
}

/* ---------- the board ---------- */

// The columns drawn: all of them, else F, the matched prefix, "…" and L (Q23).
function columnsOf(bd) {
  const N = bd.N;
  if (!bd.cut) return { list: [...Array(N).keys()], x: (j) => X0 + j * CW, gap: -1 };
  const K = Math.min(N - 1, Math.max(4, bd.pre ? bd.pre.len : 0));
  const list = [...Array(K).keys(), N - 1];
  return { list, x: (j) => (j < K ? X0 + j * CW : X0 + (K + 1) * CW), gap: K };
}

function rowHtml(bd, row, cols) {
  const { N, nt } = bd, p = row.key, r = row.r, Ls = bd.Lpart ?? bd.L;
  const sa = `<span class="${cls('bwt-sa', bd.saTags[r])}">${row.sa === null || row.sa === undefined ? '' : row.sa}</span>`;
  const cells = cols.list.map((j, k) => {
    const gap = k === cols.gap ? '<span class="bwt-ch bwt-gapc">…</span>' : '';
    const ch = nt[(p + j) % N], wrapped = p + j >= N;
    if (j === N - 1 && bd.wrap) {
      if (r >= bd.Lshown) return `${gap}<span class="bwt-ch bwt-l bwt-lpend"></span>`;
      const c = Ls[r], bad = c !== ch ? ' bwt-lbad' : '';
      return `${gap}<span class="${cls(`bwt-ch bwt-l${bad}`, bd.lTags[r])}" title="L[${r}]">${esc(shown(c))}</span>`;
    }
    if (!bd.wrap && wrapped) return `${gap}<span class="bwt-ch bwt-none"></span>`;
    const kind = j === 0 ? 'bwt-f' : wrapped ? 'bwt-w' : 'bwt-m';
    return `${gap}<span class="bwt-ch ${kind}">${esc(shown(ch))}</span>`;
  }).join('');
  return `${sa}<span class="bwt-chs">${cells}</span>`;
}

function drawBoard(b, bd, newStep) {
  if (!bd) { b.scroll.hidden = true; return; }
  b.scroll.hidden = false;
  const N = bd.N, cols = columnsOf(bd);
  const W = Math.max(X0 + N * CW, cols.x(N - 1) + CW) + 14, H = MY + N * RH + 8;
  b.board.style.width = `${W}px`;
  b.board.style.height = `${H}px`;

  // new_text, with its index; the cells a step points at (Q12, Q18).
  const under = new Map();
  for (const u of bd.under) for (let k = u.a; k <= u.b; k++) if (!under.get(k)) under.set(k, u.now ? 'hitnow' : 'hit');
  put(b.nt, `<span class="bwt-lab" style="top:4px">text</span>${[...bd.nt].map((c, k) => {
    const tags = [...(bd.ntTags[k] || []), ...(under.has(k) ? [under.get(k)] : [])];
    return `<span class="${cls('bwt-ntc', tags)}" style="left:${X0 + k * CW}px" title="new_text[${k}]">${esc(shown(c))}<i>${k}</i></span>`;
  }).join('')}`);

  // Column heads, row numbers.
  const rot = bd.wrap;
  put(b.heads, `<span style="left:${GUT}px;width:${RN}px">row</span><span style="left:${GUT + RN}px;width:${SAW}px">SA</span>${bd.rows.length ? `<span style="left:${X0}px;width:${CW}px" class="bwt-hf">F</span>${rot ? `<span style="left:${cols.x(N - 1)}px;width:${CW}px" class="bwt-hl">L</span>` : ''}` : ''}`);
  put(b.rn, bd.rows.length ? [...Array(N).keys()].map((r) => `<span class="${cls('bwt-rnum', bd.rowTags[r])}" style="top:${MY + r * RH}px">${r}</span>`).join('') : '');

  // The rows, keyed by where their suffix starts: a sort slides them (Q10, Q27).
  const keep = new Set();
  for (const row of bd.rows) {
    let el = b.rowEls.get(row.key);
    if (!el) {
      el = document.createElement('div');
      el.className = 'bwt-row bwt-enter';
      el.style.top = `${MY + row.r * RH}px`;
      b.rows.append(el);
      b.rowEls.set(row.key, el);
    }
    keep.add(row.key);
    el.style.top = `${MY + row.r * RH}px`;
    el.style.left = `${GUT + RN}px`;
    el.className = cls('bwt-row', bd.rowTags[row.r]);
    el.dataset.row = row.r;
    put(el, rowHtml(bd, row, cols));
  }
  for (const [k, el] of b.rowEls) if (!keep.has(k)) { el.remove(); b.rowEls.delete(k); }

  // The range: tinted; the one before the step, dashed; the matched prefix, framed (Q2, Q15).
  // Clamped to the board: broken code can send sp and ep past it.
  const clamp = (r) => Math.max(0, Math.min(N - 1, r));
  const box = (el, o) => {
    el.hidden = !o || o.sp > o.ep || o.ep < 0 || o.sp > N - 1;
    if (el.hidden) return;
    const a = clamp(o.sp), z = clamp(o.ep);
    el.style.cssText = `top:${MY + a * RH}px;height:${(z - a + 1) * RH}px;left:${GUT}px;width:${W - GUT - 6}px`;
  };
  box(b.tint, bd.range);
  box(b.old, bd.old);
  const on = bd.pre && (bd.pre.on || bd.range);
  b.pre.hidden = !(on && bd.pre.len > 0 && on.sp <= on.ep && on.sp >= 0 && on.ep < N);
  if (!b.pre.hidden) {
    const len = bd.cut ? Math.min(bd.pre.len, cols.gap) : bd.pre.len;
    b.pre.style.cssText = `top:${MY + on.sp * RH}px;height:${(on.ep - on.sp + 1) * RH}px;left:${X0 - 2}px;width:${len * CW + 4}px`;
  }
  // sp and ep (sp′, ep′ while a step moves them), in the gutter (Q15, Q17).
  const mk = [];
  const m = bd.marks;
  if (m.sp2 !== undefined || m.ep2 !== undefined) {
    if (Number.isInteger(m.sp2)) mk.push({ name: 'sp′', r: m.sp2 });
    if (Number.isInteger(m.ep2)) mk.push({ name: 'ep′', r: m.ep2 });
  } else if (bd.range) mk.push({ name: 'sp', r: bd.range.sp }, { name: 'ep', r: bd.range.ep });
  const rowsAt = new Map();
  for (const x of mk) rowsAt.set(x.r, [...(rowsAt.get(x.r) || []), x.name]);
  put(b.marks, [...rowsAt].map(([r, names]) => `<span class="bwt-mk${m.bad ? ' bwt-mk-bad' : ''}" style="top:${MY + Math.max(0, Math.min(N - 1, r)) * RH}px">${names.join(' ')} ▸</span>`).join(''));
  // Rank: each character's block of rows in F, its first row marked (Q13).
  put(b.blocks, (bd.blocks || []).map((x) => `<span class="bwt-blk${x.now ? ' bwt-blk-now' : ''}" style="top:${MY + x.from * RH}px;height:${(x.to - x.from + 1) * RH}px"><b>${esc(shown(x.c))}</b> ${x.from}</span>`).join(''));

  // Arrows: new_text → L while L is built (Q12); L → F, the LF-mapping (Q16).
  const lx = cols.x(N - 1), mid = (r) => MY + r * RH + RH / 2;
  const paths = [];
  if (bd.ntArrow) {
    const x1 = X0 + bd.ntArrow.from * CW + CW / 2, y1 = 24, x2 = lx + CW / 2, y2 = MY + bd.ntArrow.row * RH + 3;
    paths.push(`<path class="bwt-ar bwt-ar-nt" d="M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}" marker-end="url(#bwt-ah-b)"/>`);
  }
  for (const a of bd.lf) {
    const x1 = lx - 1, y1 = mid(a.from), x2 = X0 + CW + 1, y2 = mid(a.to), bend = (x1 - x2) * 0.35;
    paths.push(`<path class="bwt-ar bwt-ar-lf" d="M${x1},${y1} C${x1 - bend},${y1} ${x2 + bend},${y2} ${x2},${y2}" marker-end="url(#bwt-ah-y)"/>`);
  }
  b.svg.setAttribute('width', W);
  b.svg.setAttribute('height', H);
  const defs = '<defs><marker id="bwt-ah-y" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L8,4L0,8z" class="bwt-ah-y"/></marker><marker id="bwt-ah-b" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L8,4L0,8z" class="bwt-ah-b"/></marker></defs>';
  put(b.svg, defs + paths.join(''));

  // Keep the rows the step is about in view.
  if (newStep) {
    const focus = bd.range || bd.old || (bd.ntArrow ? { sp: bd.ntArrow.row, ep: bd.ntArrow.row } : null);
    const r0 = focus ? focus.sp : Object.keys(bd.rowTags).map(Number)[0];
    if (Number.isInteger(r0)) {
      const top = MY + r0 * RH, sc = b.scroll;
      if (top < sc.scrollTop || top + RH > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, top - sc.clientHeight / 3);
    }
  }
}

/* ---------- the pattern, the card, the tables ---------- */

function patHtml(f) {
  const p = f.pattern;
  if (!p || !p.text) return '';
  const done = new Set(p.done);
  const cells = [...p.text].map((c, k) => {
    const tag = k === p.bad ? 'bad' : k === p.cur ? 'cur' : done.has(k) ? 'done' : 'todo';
    return `<span class="bwt-pc bwt-${tag}" title="${esc(f.P)}[${k}]">${esc(shown(c))}<i>${k}</i>${k === p.cur ? '<u>i</u>' : ''}</span>`;
  }).join('');
  return `<span class="bwt-lab">${esc(f.P)}</span><span class="bwt-pcs">${cells}</span><span class="bwt-dir">searched right to left ◂</span>`;
}

function cardHtml(f) {
  const c = f.card;
  if (!c) return '';
  if (c.absent) return `<div class="bwt-rule bwt-bad"><b>${esc(`'${c.c}'`)} not in rank</b><span>no row starts with it → <b>[]</b></span></div>`;
  if (c.report) return `<div class="bwt-rule bwt-win"><b>multiplicity</b><span>ep − sp + 1 = ${c.ep} − ${c.sp} + 1 = <b>${c.k}</b></span><em>rows ${c.sp}..${c.ep}: SA gives where</em></div>`;
  const q = esc(`'${c.c}'`);
  const sp = `<div class="bwt-rule bwt-sp"><b>sp</b><span>rank[${q}] + occ[${q}][${c.old.sp}] = ${c.r} + ${c.osp} = <b>${c.sp}</b></span><em>[${c.old.sp}: excluded</em></div>`;
  const ep = c.show === 'sp' ? '<div class="bwt-rule bwt-wait"><b>ep</b><span>next…</span></div>'
    : `<div class="bwt-rule bwt-ep"><b>ep</b><span>rank[${q}] + occ[${q}][${c.old.ep + 1}] − 1 = ${c.r} + ${c.oep} − 1 = <b>${c.ep}</b></span><em>${c.old.ep}]: included</em></div>`;
  const code = (c.sp2 !== undefined && c.sp2 !== c.sp) || (c.show !== 'sp' && c.ep2 !== undefined && c.ep2 !== c.ep)
    ? `<div class="bwt-rule bwt-bad"><b>the code</b><span>sp = ${esc(String(c.sp2))}${c.show !== 'sp' ? `, ep = ${esc(String(c.ep2))}` : ''}</span></div>` : '';
  const empty = c.show !== 'sp' && c.empty ? `<div class="bwt-rule bwt-bad"><b>empty</b><span>sp = ${esc(String(c.sp2))} &gt; ep = ${esc(String(c.ep2))} → <b>[]</b></span></div>` : '';
  return `<div class="bwt-chead">c = ${esc(f.P)}[${c.i}] = ${q}</div>${sp}${ep}${code}${empty}`;
}

// A ruled grid: the characters across the top, the name beside the values (focus fit, Q8).
function rowTable(name, order, vals, marks, title) {
  const head = order.map((c) => `<th>${esc(shown(c))}</th>`).join('') + (marks.ghost ? `<th class="bwt-m-ghost">${esc(shown(marks.ghost))}</th>` : '');
  const body = order.map((c) => `<td class="${c === marks.read ? 'bwt-m-read' : c === marks.write ? 'bwt-m-write' : ''}">${esc(String(vals[c]))}</td>`).join('') + (marks.ghost ? '<td class="bwt-m-ghost">?</td>' : '');
  return `<table class="bwt-tab" title="${esc(title)}"><tr><th class="bwt-tn"></th>${head}</tr><tr><th class="bwt-tn">${esc(name)}</th>${body}</tr></table>`;
}

function occHtml(o) {
  const cols = [...Array(o.N + 1).keys()];
  const mark = (c, col) => o.marks.filter((x) => x.c === c && x.col === col).map((x) => `bwt-m-${x.how}`).join(' ');
  const lrow = `<tr class="bwt-lrow"><th class="bwt-tn">L</th>${cols.map((k) => (k ? `<td class="bwt-lb${o.src === k - 1 ? ' bwt-m-src' : ''}"><span>${esc(shown(o.L[k - 1] ?? ''))}</span></td>` : '<td class="bwt-lb"></td>')).join('')}</tr>`;
  const head = `<tr class="bwt-ohead"><th class="bwt-tn">occ</th>${cols.map((k) => `<th class="${o.cols && o.cols[k] ? 'bwt-colmark' : ''}">${o.cols && o.cols[k] ? `<small>${esc(o.cols[k])}</small>` : ''}${k}</th>`).join('')}</tr>`;
  // Zeros faint; where a count rises (L[k − 1] is c) a tint, so each row is a staircase (Q6, Q7).
  const cell = (c, k) => {
    const t = o.table[c] || [], x = t[k];
    const up = k > 0 && Number.isInteger(x) && x === t[k - 1] + 1 ? 'bwt-up' : x === 0 ? 'bwt-z' : '';
    return `<td class="${[up, mark(c, k)].filter(Boolean).join(' ')}">${x === undefined ? '' : esc(String(x))}</td>`;
  };
  const rows = o.order.map((c) => `<tr class="${o.newRow === c ? 'bwt-newrow' : ''}"><th>${esc(shown(c))}</th>${cols.map((k) => cell(c, k)).join('')}</tr>`).join('');
  return `<table class="bwt-tab bwt-otab" title="occ[c][i]: how many c's are in L[0..i), i excluded">${lrow}${head}${rows}</table>`;
}

function smallHtml(f) {
  const out = [];
  if (f.counts) out.push(rowTable('counts', f.counts.order, f.counts.vals, { write: f.counts.write }, 'counts[c]: how many c\'s are in L'));
  if (f.rank) out.push(rowTable('rank', f.rank.order, f.rank.vals, { read: f.rank.read, write: f.rank.write, ghost: f.rank.ghost }, 'rank[c]: the first row of M that starts with c'));
  return out.join('');
}

// A wide occ scrolls sideways: keep the columns the step reads or writes in view (Q16).
function occInView(sc) {
  const t = sc.firstElementChild;
  const cells = t ? [...t.querySelectorAll('.bwt-m-read, .bwt-m-write, .bwt-m-from, .bwt-m-src, th.bwt-colmark')] : [];
  if (!cells.length || sc.scrollWidth <= sc.clientWidth) return;
  const a = t.offsetLeft + Math.min(...cells.map((c) => c.offsetLeft));
  const z = t.offsetLeft + Math.max(...cells.map((c) => c.offsetLeft + c.offsetWidth));
  const w = sc.clientWidth;
  if (a >= sc.scrollLeft && z <= sc.scrollLeft + w) return;
  sc.scrollLeft = z - a <= w ? a - (w - (z - a)) / 2 : a - 8;
}

/* ---------- the fit (2026-12-10 focus fit design) ---------- */

// One zoom for the stage, from fixed sizes (not measured), so it stays put from step to
// step. The largest view of the run must fit beside its tables: the card beside rank or
// above it, occ below. ×1 to ×2: ×1 when they cannot sit side by side or M is too
// tall, and then M scrolls as before (Q3, Q4, Q14, Q15).
function zoomFor({ N, s }, w, h) {
  // new_text runs the full width above M, cut or not (drawBoard's W).
  const boardW = X0 + N * CW + 14, boardH = MY + N * RH + 8;
  const occW = GON + (N + 1) * GC, occH = GR + GHEAD + s * GR + s + 3;
  const smallW = GN + (s + 1) * GC, smallH = 2 * (2 * GR + 3) + 10;   // counts and rank, while rank is built
  const ways = [
    [Math.max(occW, CARDW + 10 + smallW), Math.max(CARDH, smallH) + 10 + occH],
    [Math.max(occW, CARDW, smallW), CARDH + 10 + smallH + 10 + occH],
  ];
  const z = Math.max(...ways.map(([rw, rh]) => Math.min(w / (boardW + 20 + rw), h / (PATH + Math.max(boardH, rh)))));
  return Math.min(2, Math.max(1, Math.floor(z * 20) / 20));
}

function fit(v, b, F) {
  const t = v.track, cs = getComputedStyle(t), px = (k) => parseFloat(cs[k]) || 0;
  const w = t.clientWidth - px('paddingLeft') - px('paddingRight');
  // The track only grows past the pane by what overflows it: without that, the room it has.
  const h = t.offsetHeight - Math.max(0, v.body.scrollHeight - v.body.clientHeight) - px('paddingTop') - px('paddingBottom');
  const key = F ? `${F.N}|${F.s}|${w}x${h}` : '';
  if (b.fitKey !== key) { b.fitKey = key; b.z = F ? zoomFor(F, w, h) : 1; b.room = h; }
  b.pat.style.zoom = b.stage.style.zoom = b.z === 1 ? '' : String(b.z);
  // M takes the height left under the pattern row, never less than before (Q5).
  b.scroll.style.maxHeight = `${Math.max(470, Math.floor(b.room / b.z - PATH))}px`;
}

/* ---------- the stage ---------- */

function draw(v, f, fr) {
  const b = parts(v);
  const pat = f.stage === 'search' ? patHtml(f) : '';
  put(b.pat, pat);
  b.pat.hidden = !pat;   // no row for the empty pattern (focus fit, Q5)
  fit(v, b, f.fit);
  drawBoard(b, f.board || null, fr.newStep);
  put(b.card, cardHtml(f));
  b.card.hidden = !f.card;
  put(b.tabs, smallHtml(f));
  const occ = f.occ && f.occ.order.length;
  put(b.oscroll, occ ? occHtml(f.occ) : '');
  b.oscroll.hidden = !occ;
  if (fr.newStep) occInView(b.oscroll);
}

const chip = (text, role) => `<span class="tp-ptr${role ? ` tp-role-text-${role}` : ''}">${esc(text)}</span>`;
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

export default {
  facts,
  cls: 'bwt-pane',
  legend: [
    ['bwt-sw-range', 'rows sp..ep'], ['bwt-sw-pre', 'the pattern found so far'], ['bwt-sw-c', 'c in L: can grow'],
    ['bwt-sw-lf', 'LF-mapping'], ['bwt-sw-read', 'read'], ['bwt-sw-write', 'written'], ['bwt-sw-bad', 'not found'], ['bwt-sw-hit', 'a match in the text'],
  ],
  header: (f) => {
    if (['start', 'build', 'between', 'ready', 'print'].includes(f.phase) && f.idx && !f.idx.long) return `<span class="tp-arr">index("${esc(cut(f.idx.text, 16))}")</span>${f.idx.N ? chip(`n = ${f.idx.N}`) : ''}`;
    if (!f.run) return '';
    const p = f.ptr;
    return `<span class="tp-arr">${esc(f.fn)}("${esc(cut(f.run.pat, 14))}")</span>${f.run.str ? chip(`m = ${f.run.m}`) : ''}${
      p && Number.isInteger(p.sp) ? chip(`sp = ${p.sp}`, 'left') : ''}${p && Number.isInteger(p.ep) ? chip(`ep = ${p.ep}`, 'right') : ''}${p && Number.isInteger(p.i) ? chip(`i = ${p.i}`) : ''}`;
  },
  counters: (f) => (f.naive === null ? [] : [
    `steps <b>${f.steps}</b>`, `lookups <b>${f.lookups}</b>`,
    ...(f.mult !== null ? [`matches <b>${f.mult}</b>`] : []),
    `naive <b>${f.naive}</b>`,
  ]),
  draw,
};
