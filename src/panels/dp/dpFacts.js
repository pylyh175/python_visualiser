/* ═══════════════ Dynamic programming frame contract ═══════════════
   2026-12-03 coin change design (hues: unbounded knapsack). A DP problem's facts
   module (coinFacts.js, knapFacts.js, …)
   exports NEEDS, scan(code) → scan | null, analyse(steps, scan) → one frame per
   step (null where the table is not in scope) and legend(scan). dpPane.js draws
   any frame below; nothing there knows a problem. 1D tables only for now — a 2D
   problem adds a `grid` field here and its drawing in dpPane.js.

   Frame fields (all but name / values / caption optional):
     name      the table's variable name
     values    display text per cell ('0', '3', '∞')
     subs      small text under each value (the coin that gave it: '+5'), or ''
     hues      per cell: the colour (0..HUES-1) of its sub label, or null —
               a problem with several kinds of choice (knapsack items) gives
               each choice one hue; arcs, tray items and used items take one too
     titles    hover text per cell (why the cell holds its value)
     tags      { idx: [tag, …] } from TAGS
     markers   [{ name, idx, role }] under the cells (pointer roles)
     arcs      [{ from, to, label, state }] over the cells: from → to, a
               state from ARC_STATES; `from` may equal a wrapped index
     float     { idx, text }: a candidate value hovering over a cell
     strike    { idx, old }: the value a write just replaced
     tray      { label, items: [{ text, state, badge? }] }: the choices tried
               for this cell (coins), state from TRAY_STATES
     work      [{ text, cls? }]: the recurrence, filled in (cls from WORK_CLS)
     why       { idx: work }: each finished cell's frozen recurrence (hover)
     chains    { idx: { cells: [idx, …], picks: [text, …], derived, text? } }:
               how a cell's answer is built, walking back (hover); text, when
               given, is shown instead of "k = pick + pick"; hues?: one per pick
     rows      [{ label, values, tags?, title? }]: extra rows aligned to the
               cells (a greedy row, a pass ladder)
     used      { label, items: [text], hues?, note? }: what the walk back collected
     badges    [{ text, tone?, title? }]
     caption, tone ('good' | 'warn' | ''), warn, note
     writes    cells whose value just changed (drop-in animation)
     flashes   [{ idx, cls }]
     ran       { line, text }: the code line that just ran (a chip before the caption)
     event     what happened (read by sims)

   A 2D table (0/1 knapsack) sends `grid` and an empty `values`:
     grid      { header: [text per column], corner, rows: [{ text, sub?, hue?,
               values, subs, hues }], tags: { 'r,k': [tag] }, arrows: [{ from:
               [r, k], to: [r, k], label, state, hue? }], chains: { 'r,k': {
               cells: [[r, k], …], picks, hues?, text } }, why: { 'r,k': work },
               writes: ['r,k'], float: { cell: [r, k], text } | null,
               focus: [r, k] | null (the cell the column window keeps in view),
               kind?: 'maze' (drawn as a maze: walls, start S, finish F),
               routes?: { total, label, list: [{ cells: [[r, k], …], text }] }
               (a stepper draws one route at a time) }
     A grid chain may give `region`: [[r, k], …] cells shaded on hover.
     rows (greedy) then align to grid columns. */

export const TAGS = ['cur', 'src', 'up', 'inf', 'empty', 'unset', 'win', 'changed', 'walk', 'final', 'wrap', 'diff', 'same', 'wall', 'start', 'finish', 'dead', 'route'];
export const HUES = 8;
export const ARC_STATES = ['try', 'win', 'lose', 'tie', 'wrap', 'walk', 'chain'];
export const TRAY_STATES = ['idle', 'cur', 'skip', 'nohelp', 'worse', 'tie', 'win', 'done'];
export const WORK_CLS = ['skip', 'inf', 'best', 'cur', 'muted'];
export const ROLES = ['left', 'right', 'slow', 'fast', 'min'];

function checkGrid(g, fail) {
  const cols = g.header.length, R = g.rows.length;
  const cellOk = (p) => Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[0] < R && p[1] >= 0 && p[1] < cols;
  const keyOk = (kk) => cellOk(kk.split(',').map(Number));
  const hueOk = (h) => h == null || (Number.isInteger(h) && h >= 0 && h < HUES);
  for (const r of g.rows) if (typeof r.text !== 'string' || r.values.length !== cols || r.values.some((x) => typeof x !== 'string') || r.subs.length !== cols || !r.hues.every(hueOk) || !hueOk(r.hue)) fail(`bad grid row ${JSON.stringify(r)}`);
  for (const [kk, list] of Object.entries(g.tags)) if (!keyOk(kk) || list.some((t) => !TAGS.includes(t))) fail(`bad grid tags at ${kk}: ${JSON.stringify(list)}`);
  for (const a of g.arrows) if (!cellOk(a.from) || !cellOk(a.to) || !ARC_STATES.includes(a.state) || typeof a.label !== 'string' || !hueOk(a.hue)) fail(`bad grid arrow ${JSON.stringify(a)}`);
  for (const [kk, c] of Object.entries(g.chains)) if (!keyOk(kk) || !c.cells.every(cellOk) || c.picks.length !== c.cells.length - 1 || typeof c.text !== 'string' || (c.region && !c.region.every(cellOk))) fail(`bad grid chain at ${kk}`);
  if (g.kind != null && typeof g.kind !== 'string') fail('bad grid kind');
  if (g.routes && (!Number.isInteger(g.routes.total) || typeof g.routes.label !== 'string' || g.routes.list.some((rt) => !rt.cells.every(cellOk) || typeof rt.text !== 'string' || rt.text.length !== rt.cells.length - 1))) fail('bad grid routes');
  for (const kk of g.writes) if (!keyOk(kk)) fail(`bad grid write ${kk}`);
  if (g.float && (!cellOk(g.float.cell) || typeof g.float.text !== 'string')) fail('bad grid float');
  if (g.focus && !cellOk(g.focus)) fail('bad grid focus');
}

export function checkFrame(f, where = 'frame') {
  const fail = (m) => { throw new Error(`${where}: ${m}`); };
  if (typeof f.name !== 'string') fail('name must be a string');
  if (!Array.isArray(f.values) || f.values.some((x) => typeof x !== 'string')) fail('values must be strings');
  const n = f.grid ? f.grid.header.length : f.values.length;
  const idxOk = (k) => Number.isInteger(k) && k >= 0 && k < n;
  if (f.grid) checkGrid(f.grid, fail);
  if (f.subs && (f.subs.length !== n || f.subs.some((x) => typeof x !== 'string'))) fail('subs must match values');
  const hueOk = (h) => h == null || (Number.isInteger(h) && h >= 0 && h < HUES);
  if (f.hues && (f.hues.length !== n || !f.hues.every(hueOk))) fail('hues must match values');
  for (const [k, list] of Object.entries(f.tags || {})) {
    if (!idxOk(Number(k)) || !Array.isArray(list) || list.some((t) => !TAGS.includes(t))) fail(`bad tags at ${k}: ${JSON.stringify(list)}`);
  }
  for (const m of f.markers || []) if (typeof m.name !== 'string' || !ROLES.includes(m.role) || !idxOk(m.idx)) fail(`bad marker ${JSON.stringify(m)}`);
  for (const a of f.arcs || []) if (!idxOk(a.from) || !idxOk(a.to) || !ARC_STATES.includes(a.state) || typeof a.label !== 'string' || !hueOk(a.hue)) fail(`bad arc ${JSON.stringify(a)}`);
  if (f.float != null && (!idxOk(f.float.idx) || typeof f.float.text !== 'string')) fail(`bad float ${JSON.stringify(f.float)}`);
  if (f.strike != null && (!idxOk(f.strike.idx) || typeof f.strike.old !== 'string')) fail(`bad strike ${JSON.stringify(f.strike)}`);
  if (f.tray != null) for (const it of f.tray.items) if (typeof it.text !== 'string' || !TRAY_STATES.includes(it.state) || !hueOk(it.hue)) fail(`bad tray item ${JSON.stringify(it)}`);
  const workOk = (w) => Array.isArray(w) && w.every((p) => typeof p.text === 'string' && (p.cls == null || WORK_CLS.includes(p.cls)));
  if (f.work != null && !workOk(f.work)) fail('bad work');
  for (const [k, w] of Object.entries(f.why || {})) if (!idxOk(Number(k)) || !workOk(w)) fail(`bad why at ${k}`);
  for (const [k, c] of Object.entries(f.chains || {})) if (!idxOk(Number(k)) || !c.cells.every(idxOk) || c.picks.length !== c.cells.length - 1 || (c.text != null && typeof c.text !== 'string') || (c.hues && !c.hues.every(hueOk))) fail(`bad chain at ${k}`);
  for (const r of f.rows || []) {
    if (typeof r.label !== 'string' || !Array.isArray(r.values) || r.values.length !== n) fail(`bad row ${JSON.stringify(r)}`);
    for (const [k, list] of Object.entries(r.tags || {})) if (!idxOk(Number(k)) || list.some((t) => !TAGS.includes(t))) fail(`bad row tags at ${k}`);
  }
  if (f.used != null && (!Array.isArray(f.used.items) || f.used.items.some((x) => typeof x !== 'string') || (f.used.hues && !f.used.hues.every(hueOk)))) fail('bad used');
  for (const b of f.badges || []) if (typeof b.text !== 'string') fail('badge text');
  if (f.ran != null && (!Number.isInteger(f.ran.line) || typeof f.ran.text !== 'string')) fail('bad ran');
  if (typeof f.caption !== 'string') fail('caption must be a string');
  for (const k of f.writes || []) if (!idxOk(k)) fail(`bad write ${k}`);
  for (const x of f.flashes || []) if (!idxOk(x.idx) || typeof x.cls !== 'string') fail(`bad flash ${JSON.stringify(x)}`);
}
