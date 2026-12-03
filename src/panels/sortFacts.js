/* ═══════════════ Sorting facts: shared contract + helpers (pure) ═══════════════
   2026-12-02 sorting framework design. Every sorting algorithm is one facts
   module (bubbleFacts.js, selectionFacts.js, …) registered in sorts.js and
   drawn by the one generic pane, sortPane.js. A facts module exports:

     NEEDS                 message when the code has no such sort
     scan(code)            source scan → scan object, or null
     analyse(steps, scan)  one FRAME per tracer step (null = not detected)
     legend(scan)          [[tag, text], …] under the bars

   FRAME — everything the pane draws for one step:
     arr       main array snapshot (bars; numbers get value heights)
     name      the array's variable name (header strip)
     markers   [{ name, idx, role }]  role: left | right | slow | fast | min
     tags      { idx: [tag, …] }      tag: done | sorted | hit | cmp | key |
                                      hole | range | out | less | more |
                                      lhalf | rhalf | taken | heap | largest
                                      (CSS .sb-<tag>; a
                                      held frame keeps only done / sorted /
                                      range / out). done = final place,
                                      sorted = in order so far, not final;
                                      hole = slot whose value was lifted out;
                                      less / more = partition zones (smaller
                                      than the pivot / not smaller); lhalf /
                                      rhalf = merge halves; taken = value
                                      already copied out; heap = inside a
                                      part that is heap-ordered; largest =
                                      the largest of a parent and its children
                                      so far (heap sort)
     badges    [{ text, tone?: 'good'|'warn', title? }]  header strip
     caption   plain text; tone '' | 'good' | 'warn'; warn = extra ⚠ text
     event     free-form; 'done' = the final verdict, kept after return
     moves     [{ from, to, lift? }]  a bar that arrived at `to` from `from`
                                      this step (a swap is two moves, a shift one)
     writes    [idx]                  values written from outside the array
     flashes   [{ idx, cls }]         one-shot CSS classes (tp-found, sb-pop …)
     rows      [{ label, values, tags?, heads?, subs? }]  optional extra
                                      arrays drawn as small cells (counts,
                                      buckets); heads / subs = text above /
                                      below each cell (the value a counter
                                      counts, its index)
     float     { idx, value } | null  a value held outside the array (insertion
                                      key), drawn as a bar hovering over slot idx;
                                      it glides as idx changes
     guide     { value, from, to, label } | null  a dashed line at the height
                                      value would have, across bars from..to
                                      (the quick sort pivot line)
     tree      [{ lo, hi, depth, state, pivot?, title? }]  a range tree under
                                      the bars, one row per depth, each node a
                                      bracket over columns lo..hi (lo > hi =
                                      empty range); state active | open | done |
                                      todo (planned, not called yet); pivot =
                                      index marked inside the bracket; label =
                                      text instead of the range (merged values)
     lane      { label, values, offset, tags?, labels? } | null  a row of value
                                      boxes under the bars, box k under bar
                                      offset + k (merge sort's temp buffer);
                                      tags { k: [tag] }, labels { k: text }
     flights   [{ from, to, value }]  a value copied this step, drawn flying
                                      between { bar: idx }, { lane: k } and
                                      { row: r, k } (cell k of rows[r])
     labels    { idx: text }          bar text instead of the value (5ᵃ / 5ᵇ)
     heap      { size, ids, path } | null  the array drawn again as a binary
                                      tree under the bars (node k's children
                                      are 2k+1 and 2k+2, same tags, markers
                                      and labels as the bars); nodes from size
                                      on are cut off (sorted tail), with a
                                      divider between bar size − 1 and size;
                                      ids = a stable key per value so a swap
                                      glides; path = the indexes the sinking
                                      value has moved down, parent to child
     digit     place | null             underline this digit (0 = ones) in
                                      every bar's number (radix sort)
     ladder    { rows, width, place, active, ties, sup } | null  the list
                                      after every pass (radix sort), one row
                                      each under the bars: rows [{ label,
                                      values, ids }] (ids = a stable key per
                                      item, lines join an id from row to
                                      row); numbers padded to width digits;
                                      place = the digit being sorted now
                                      (amber in the last row), row r is
                                      sorted by its r lowest digits (teal);
                                      active / ties = ids whose path is lit;
                                      sup { id: text } = duplicate tag
   checkFrame() below is the executable form of this contract. */

export const TAGS = ['done', 'sorted', 'hit', 'cmp', 'key', 'hole', 'range', 'out', 'less', 'more', 'lhalf', 'rhalf', 'taken', 'heap', 'largest'];
export const TREE_STATES = ['active', 'open', 'done', 'todo'];
export const ROLES = ['left', 'right', 'slow', 'fast', 'min'];

export const ID = '[A-Za-z_]\\w*';
export const FLIP = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };

// Source lines with comments dropped (1-based line k is lines[k - 1]).
export const codeLines = (code) => String(code || '').split('\n').map((t) => t.replace(/#.*$/, ''));
// `for x in range(` loop variables in source order.
export function rangeLoopVars(lines) {
  const re = new RegExp(`^\\s*for\\s+(${ID})\\s+in\\s+range\\s*\\(`);
  return lines.map((t) => re.exec(t)).filter(Boolean).map((m) => m[1]);
}
export const lineSet = (lines, re) => new Set(lines.flatMap((t, k) => (re.test(t) ? [k + 1] : [])));

const indent = (t) => t.match(/^\s*/)[0].length;
// Lines (1-based) of the block under line k: deeper-indented lines, blank
// lines inside it included, trailing blank lines dropped.
export function blockOf(lines, k) {
  const ind = indent(lines[k - 1]);
  const out = [];
  for (let n = k; n < lines.length; n++) {
    if (lines[n].trim() && indent(lines[n]) <= ind) break;
    out.push(n + 1);
  }
  while (out.length && !lines[out[out.length - 1] - 1].trim()) out.pop();
  return out;
}
// Every `def`: name, line, body lines, how often the body calls itself
// (2+ = the recursive sort of quick / merge sort).
export function defsOf(lines) {
  return lines.flatMap((t, k) => {
    const m = new RegExp(`^\\s*def\\s+(${ID})\\s*\\(`).exec(t);
    if (!m) return [];
    const body = blockOf(lines, k + 1);
    const calls = body.reduce((c, ln) => c + (lines[ln - 1].match(new RegExp(`\\b${m[1]}\\s*\\(`, 'g')) || []).length, 0);
    return [{ fn: m[1], line: k + 1, body, calls }];
  });
}

export const isIdx = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
export const callId = (st) => {
  const s = (st && st.stack) || [];
  return s.length ? s[s.length - 1].id : null;
};
export const fmt = (v) => (typeof v === 'string' ? JSON.stringify(v) : String(v));

// a OP b the way Python would for numbers / strings; null for anything else.
export function cmpVals(x, y, op) {
  const ok = (typeof x === 'number' && typeof y === 'number') || (typeof x === 'string' && typeof y === 'string');
  if (!ok) return null;
  return op === '>' ? x > y : op === '<' ? x < y : op === '>=' ? x >= y : x <= y;
}
// x may sit before y in a sorted (asc / desc) array.
export const inOrder = (x, y, asc) => cmpVals(x, y, asc ? '<=' : '>=') === true;
export function isSorted(arr, from = 0, to = arr.length, asc = true) {
  for (let k = from; k + 1 < to; k++) if (!inOrder(arr[k], arr[k + 1], asc)) return false;
  return true;
}

// Pairs out of order (k < m but arr[k] belongs after arr[m]): the work any
// sort of neighbour moves (bubble swaps, insertion shifts) must do.
export function inversions(arr, asc = true) {
  let c = 0;
  for (let k = 0; k < arr.length; k++) for (let m = k + 1; m < arr.length; m++) if (cmpVals(arr[k], arr[m], asc ? '>' : '<') === true) c++;
  return c;
}

// Indexes whose value differs between two snapshots of the same array.
export function changedIdx(before, after) {
  if (!before || !after) return [];
  const out = [];
  for (let k = 0; k < Math.max(before.length, after.length); k++) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out.push(k);
  }
  return out;
}

// Frame builders.
export function addTag(tags, idx, tag) { (tags[idx] || (tags[idx] = [])).push(tag); }
export function tagRange(tags, from, to, tag) { for (let k = from; k < to; k++) addTag(tags, k, tag); }
export const swapMoves = (a, b) => [{ from: a, to: b, lift: true }, { from: b, to: a }];
export const flashAll = (n, cls = 'tp-found') => Array.from({ length: n }, (_, idx) => ({ idx, cls }));

// The executable contract: throws on the first malformed field.
export function checkFrame(f, where = 'frame') {
  const fail = (m) => { throw new Error(`${where}: ${m}`); };
  if (!Array.isArray(f.arr)) fail('arr must be an array');
  if (typeof f.name !== 'string') fail('name must be a string');
  const n = f.arr.length;
  const idxOk = (k, len = n) => Number.isInteger(k) && k >= 0 && k < len;
  for (const m of f.markers || []) {
    if (typeof m.name !== 'string' || !ROLES.includes(m.role) || !idxOk(m.idx)) fail(`bad marker ${JSON.stringify(m)}`);
  }
  for (const [k, list] of Object.entries(f.tags || {})) {
    if (!idxOk(Number(k)) || !Array.isArray(list) || list.some((t) => !TAGS.includes(t))) fail(`bad tags at ${k}: ${JSON.stringify(list)}`);
  }
  for (const b of f.badges || []) if (typeof b.text !== 'string') fail('badge text');
  if (typeof f.caption !== 'string') fail('caption must be a string');
  for (const m of f.moves || []) if (!idxOk(m.from) || !idxOk(m.to)) fail(`bad move ${JSON.stringify(m)}`);
  for (const k of f.writes || []) if (!idxOk(k)) fail(`bad write ${k}`);
  for (const x of f.flashes || []) if (!idxOk(x.idx) || typeof x.cls !== 'string') fail(`bad flash ${JSON.stringify(x)}`);
  if (f.float != null && !idxOk(f.float.idx)) fail(`bad float ${JSON.stringify(f.float)}`);
  if (f.guide != null) {
    const g = f.guide;
    if (typeof g.value !== 'number' || !idxOk(g.from) || !idxOk(g.to) || g.from > g.to || typeof g.label !== 'string') fail(`bad guide ${JSON.stringify(g)}`);
  }
  for (const t of f.tree || []) {
    const ok = Number.isInteger(t.lo) && Number.isInteger(t.hi) && t.lo >= 0 && t.lo <= n && t.hi >= -1 && t.hi < n
      && t.lo <= t.hi + 1 && Number.isInteger(t.depth) && t.depth >= 0 && TREE_STATES.includes(t.state)
      && (t.pivot == null || (idxOk(t.pivot) && t.pivot >= t.lo && t.pivot <= t.hi));
    if (!ok || (t.label != null && typeof t.label !== 'string')) fail(`bad tree node ${JSON.stringify(t)}`);
  }
  if (f.lane != null) {
    const l = f.lane, len = Array.isArray(l.values) ? l.values.length : -1;
    if (typeof l.label !== 'string' || len < 0 || !Number.isInteger(l.offset) || l.offset < 0 || l.offset + len > n) fail(`bad lane ${JSON.stringify(l)}`);
    for (const [k, list] of Object.entries(l.tags || {})) {
      if (!idxOk(Number(k), len) || !Array.isArray(list) || list.some((t) => !TAGS.includes(t))) fail(`bad lane tags at ${k}`);
    }
    for (const [k, t] of Object.entries(l.labels || {})) if (!idxOk(Number(k), len) || typeof t !== 'string') fail(`bad lane label at ${k}`);
  }
  const endOk = (e) => e && ((e.bar != null && idxOk(e.bar)) || (e.lane != null && f.lane && idxOk(e.lane, f.lane.values.length))
    || (e.row != null && f.rows && f.rows[e.row] && idxOk(e.k, f.rows[e.row].values.length)));
  for (const x of f.flights || []) if (!endOk(x.from) || !endOk(x.to)) fail(`bad flight ${JSON.stringify(x)}`);
  for (const [k, t] of Object.entries(f.labels || {})) if (!idxOk(Number(k)) || typeof t !== 'string') fail(`bad label at ${k}`);
  if (f.digit != null && !(Number.isInteger(f.digit) && f.digit >= 0)) fail(`bad digit ${f.digit}`);
  if (f.ladder != null) {
    const l = f.ladder;
    if (!Array.isArray(l.rows) || !l.rows.length || !Number.isInteger(l.width) || l.width < 1) fail('bad ladder');
    for (const r of l.rows) {
      if (typeof r.label !== 'string' || !Array.isArray(r.values) || !Array.isArray(r.ids) || r.ids.length !== r.values.length
        || new Set(r.ids).size !== r.ids.length || r.values.length !== l.rows[0].values.length) fail(`bad ladder row ${JSON.stringify(r)}`);
    }
    if (l.place != null && !(Number.isInteger(l.place) && l.place >= 0)) fail('bad ladder place');
    if (!Array.isArray(l.active) || !Array.isArray(l.ties)) fail('bad ladder highlights');
  }
  if (f.heap != null) {
    const h = f.heap;
    if (!Number.isInteger(h.size) || h.size < 0 || h.size > n || !Array.isArray(h.ids) || h.ids.length !== n
      || new Set(h.ids.map(String)).size !== n || !Array.isArray(h.path)) fail(`bad heap ${JSON.stringify(h)}`);
    h.path.forEach((k, j) => { if (!idxOk(k) || (j && (k - 1) >> 1 !== h.path[j - 1])) fail(`bad heap path ${JSON.stringify(h.path)}`); });
  }
  for (const r of f.rows || []) {
    if (typeof r.label !== 'string' || !Array.isArray(r.values)) fail('bad row');
    for (const key of ['heads', 'subs']) if (r[key] != null && (!Array.isArray(r[key]) || r[key].length !== r.values.length)) fail(`bad row ${key}`);
    for (const list of Object.values(r.tags || {})) if (list.some((t) => !TAGS.includes(t))) fail(`bad row tag ${list}`);
  }
  return true;
}
