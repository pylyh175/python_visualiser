/* ═══════════════ Configuration & constants (single source of truth) ═══════════════ */

// Hint text shown while the editor is unlocked.
export const HINT_DEFAULT = 'Type or paste Python code, then click Visualize.';

// ── DSA selection (2026-11-03-dsa-dropdown-design.md, mode-gating design) ──
// Single source of truth for the mode dropdown in the toolbar. status
// 'ready' = implemented, 'planned' = selectable but inert (hint only, runs
// as usual). (none) is the blank default: nothing chosen, the code runs and
// displays normally. Each future DSA registers one entry here — and, later,
// its own visualiser module against the same id.
// Sub-modes use dot notation: parent.submode (e.g., 'two-pointers.remove-duplicate')
// Pure display folders (folder: true, e.g. the 2026-11-05 'DSA' folder) use
// the same notation ('dsa.stack'), but dsaFamily() strips the folder prefix so
// every family check / visualiser gate still sees 'stack'.
export const DSA_MODES = [
  { id: 'none', label: '(none / normal run)', status: 'ready' },
  { id: 'recursion', label: 'Recursion', status: 'ready', subModes: [
    { id: 'recursion.fibonacci', label: 'Fibonacci', status: 'ready' },
    { id: 'recursion.factorial', label: 'Factorial', status: 'planned' },
    { id: 'recursion.binary-search', label: 'Binary Search', status: 'ready' },
    { id: 'recursion.tower-of-hanoi', label: 'Tower of Hanoi', status: 'ready' },
    { id: 'recursion.permutations', label: 'Permutations', status: 'ready' },
    { id: 'recursion.n-queens', label: 'N-Queens', status: 'ready' },
  ] },
  { id: 'sorting', label: 'Sorting algorithm', status: 'ready', subModes: [
    { id: 'sorting.bubble-sort', label: 'Bubble Sort', status: 'ready' },
    { id: 'sorting.selection-sort', label: 'Selection Sort', status: 'ready' },
    { id: 'sorting.insertion-sort', label: 'Insertion Sort', status: 'ready' },
    { id: 'sorting.quick-sort', label: 'Quick Sort', status: 'ready' },
    { id: 'sorting.merge-sort', label: 'Merge Sort', status: 'ready' },
    { id: 'sorting.heap-sort', label: 'Heap Sort', status: 'ready' },
    { id: 'sorting.counting-sort', label: 'Counting Sort', status: 'ready' },
    { id: 'sorting.radix-sort', label: 'Radix Sort', status: 'ready' },
    { id: 'sorting.tim-sort', label: 'Tim Sort', status: 'ready' },
  ] },
  {
    id: 'two-pointers', label: 'Two Pointers', status: 'ready', subModes: [
      { id: 'two-pointers.remove-duplicate', label: 'Remove Duplicate' },
      { id: 'two-pointers.two-sum', label: 'Two Sum' },
      { id: 'two-pointers.reverse-array-string', label: 'Reverse Array/String' },
      { id: 'two-pointers.valid-palindrome', label: 'Valid Palindrome' },
      { id: 'two-pointers.container-with-most-water', label: 'Container With Most Water' }
    ]
  },
  {
    id: 'dynamic-programming', label: 'Dynamic Programming', status: 'ready', subModes: [
      { id: 'dynamic-programming.coins-change', label: 'Coins Change', status: 'ready' },
      { id: 'dynamic-programming.unbounded-knapsack', label: 'Unbounded Knapsack', status: 'ready' },
      { id: 'dynamic-programming.0-1-knapsack', label: '0/1 Knapsack', status: 'ready' },
      { id: 'dynamic-programming.maze-paths', label: 'Maze Paths', status: 'ready' }
    ]
  },
  {
    id: 'dsa', label: 'DSA', folder: true, status: 'ready', subModes: [
      { id: 'dsa.stack', label: 'Stack', status: 'ready' },
      { id: 'dsa.queue', label: 'Queue', status: 'ready' },
      { id: 'dsa.circular queue', label: 'Circular Queue', status: 'ready' },
      { id: 'dsa.linked-list', label: 'Linked List', status: 'ready' },
      { id: 'dsa.hash-table-linear-probe', label: 'Hash Table (Linear Probing)', status: 'ready' },
      { id: 'dsa.hash-table-separate-chaining', label: 'Hash Table (Separate Chaining)', status: 'ready' },
      { id: 'dsa.binary-search-tree', label: 'Binary Search Tree(BST)', status: 'ready' },
      { id: 'dsa.avl-tree', label: 'AVL Tree', status: 'ready' },
      { id: 'dsa.red-black-tree', label: 'Red Black Tree', status: 'ready' },
      { id: 'dsa.b-tree', label: 'B-Tree', status: 'ready' },
      { id: 'dsa.trie', label: 'Trie', status: 'ready' },
      { id: 'dsa.suffix-tree', label: 'Suffix Tree', status: 'ready' },
      { id: 'dsa.suffix-tree-ukkonen', label: 'Suffix Tree (Ukkonen)', status: 'ready' },
      { id: 'dsa.binary-heap', label: 'Binary Heap', status: 'ready' },
      { id: 'dsa.fibonacci-heap', label: 'Fibonacci Heap', status: 'ready' }
    ]
  },
  {
    id: 'graph', label: 'Graphs', status: 'ready', subModes: [
      { id: 'graph.bfs', label: 'BFS', status: 'ready' },
      { id: 'graph.dfs', label: 'DFS', status: 'ready' },
      { id: 'graph.dijkstra', label: 'Dijkstra', status: 'ready' },
      { id: 'graph.kahns', label: "Kahn's Algorithm", status: 'ready' },
      { id: 'graph.prim', label: "Prim's Algorithm", status: 'ready' },
      { id: 'graph.kruskal', label: "Kruskal's Algorithm", status: 'ready' },
      { id: 'graph.floyd-warshall', label: 'Floyd-Warshall', status: 'ready' },
      { id: 'graph.bellman-ford', label: 'Bellman-Ford', status: 'ready' },
      { id: 'graph.ford-fulkerson', label: 'Ford-Fulkerson', status: 'ready' } 
    ]
  },
  {
    id: 'pattern-matching', label: 'Pattern Matching', status: 'planned', subModes: [
      { id: 'pattern-matching.z-algorithm', label: 'Z-Algorithm', status: 'planned' },
      { id: 'pattern-matching.boyer-moore', label: 'Boyer-Moore', status: 'planned' },
      { id: 'pattern-matching.bwt', label: 'Burrows-Wheeler Transform (BWT)', status: 'planned' }
    ]
  },
  {
    id: 'data-compression', label: 'Data Compression', status: 'planned', subModes: [
      { id: 'data-compression.huffman-coding', label: 'Huffman Coding', status: 'planned' },
      { id: 'data-compression.elias-omega', label: 'Elias Omega', status: 'planned' },
      { id: 'data-compression.lz77', label: 'Lempel-Ziv 77 (LZ77)', status: 'planned' }
    ]
  }
];
export const DSA_STORE_KEY = 'vizDsaMode';

// Flat lookup across the registry, including sub-modes. An unknown id falls
// back to the blank default so a stale persisted value can never name a
// nonexistent mode.
export function dsaEntryById(id) {
  for (const m of DSA_MODES) {
    if (m.id === id) return m;
    for (const s of m.subModes || []) if (s.id === id) return s;
  }
  return DSA_MODES[0];
}

// Family of a stored id: sub-modes (dot notation, e.g. 'two-pointers.two-sum')
// belong to their parent's family; top-level ids are their own family. Every
// mode check in the render paths goes through this — never through the
// trigger's label text, which is cosmetic (breadcrumb) only.
export function dsaFamily(id = 'none') {
  const own = dsaEntryById(id).id;
  if (!own.includes('.')) return own;
  const parent = own.slice(0, own.indexOf('.'));
  // A pure display folder is no family: 'dsa.stack' is the 'stack' family.
  return DSA_MODES.find((m) => m.id === parent).folder ? own.slice(parent.length + 1) : parent;
}

// ── Recursion tree ──
export const TREE_NODE_CAP = 20000;   // nodes drawn; overflow becomes a summary row
export const TREE_SVG_CAP = 250;      // graphical (SVG) tree limit; bigger trees use the text view

// ── Stack visualiser (2026-11-03-stack-visualiser-design.md) ──
// Capacity-driven figure (2026-11-26 capacity design, grilled Q1–Q15): the
// instance's own capacity decides whether ONE dashed "room left" box is
// drawn above the content — the figure never pads out to the capacity.
// Sources, in order: the instance snapshot's capacity attribute (first name
// present in this list), then the `__init__` frame's local while that frame
// is the recorded top (same `sig` match as stackOpKey), then unknown.
// Only a genuine int > 0 counts: strings, floats, booleans (True is an int in
// Python) and 0/negative values all mean unknown.
export const STACK_CAPACITY_NAMES = [
  'max_capacity', 'capacity', 'max_size', 'maxsize', 'cap', 'limit',
  '_max_capacity', '_capacity', '_cap',
];
// Contract C (grilled): a user-defined class qualifies with `push` + `pop`;
// optional ops degrade gracefully — a missing method simply never matches a
// frame, its visual never appears. Each method is recorded with the def's
// LINE NUMBER, which matches the runner's per-frame `sig` (= co_firstlineno).
export const STACK_CONTRACT = [
  { key: 'push', names: ['push'] },
  { key: 'pop', names: ['pop'] },
  { key: 'peek', names: ['peek', 'top'] },
  { key: 'init', names: ['__init__'] },
  { key: 'empty', names: ['is_empty', 'isEmpty', '__bool__'] },
  { key: 'size', names: ['size', 'length', '__len__'] },
];

// ── Editor indentation ──
export const INDENT = '    ';   // one indentation level
// Line that closes one block level (return/pass/break/continue/raise).
export const DEDENT_LINE = /^\s*(return\b|pass\b|break\b|continue\b|raise\b)/;
// Compound-header keyword line (if/for/while/def/try/with/match …).
export const COMPOUND_KW = /^(?:\s*)(?:async\s+)?(?:if|elif|else|for|while|try|except|finally|with|def|class|match|case)\b/;

// ── Step auto-scroll (navigation/steps.js) ──
export const STEP_MARGIN = 22;        // px of breathing room so a tracked line never
// glues to the viewport edge
export const STEP_ANIM_MS = 150;      // glide time for automatic step adjustments

// ── Auto-play (navigation/play.js, 2026-11-15, grilled Q1–Q12) ──
// Per-step delay in ms for each playback speed. Fixed delays, not scaled to
// step count — a long run simply takes longer at Low, same as a video.
export const PLAY_SPEEDS = {
  low: 1000,
  normal: 450,
  high: 150,
};
export const PLAY_DEFAULT_SPEED = 'normal';   // session-only choice, resets per load

// ── Splitters ──
export const MIN_RIGHT = 260;               // narrowest the output column may get
export const MIN_LEFT = 320;                // narrowest the editor column may get
export const MIN_VARS = 48;                 // shortest the variables panel may get
export const OUT_BODY_MIN = 80;             // #outputBody's own min-height (style.css)

// ── Data-science wheels: deferred to first use (2026-11-13, grilled Q1–Q2) ──
// Boot used to loadPackage pandas+matplotlib+sklearn before the run path —
// ~15–20 s of wheel fetch (sklearn alone pulls scipy+joblib+threadpoolctl)
// before the ready pill. Now boot fetches numpy only (near-instant, and
// pandas/matplotlib depend on it), and a run fetches the wheels its own
// code imports just before executing. One table is the single source of
// truth: Python import name → Pyodide package name (sklearn's distribution
// is 'scikit-learn' — the alias the boot loop already had to carry).
export const DS_PACKAGES = {
  numpy: 'numpy',
  pandas: 'pandas',
  matplotlib: 'matplotlib',
  sklearn: 'scikit-learn',
};

// Pyodide package names a piece of code needs (root module of every
// `import X` / `from X import …` present in DS_PACKAGES), order-stable by
// first appearance. Plain string scan: runner.py's ast-based
// _viz_user_import_names is nested inside __viz_run and unreachable from
// JS, and the table keeps the audit able to pin the mapping.
export function neededDsPackages(code) {
  const roots = new Set();
  const re = /^\s*(?:import\s+([\w.]+)|from\s+([\w.]+)\s+import\b)/gm;
  for (let m; (m = re.exec(code)) !== null;) {
    roots.add((m[1] || m[2]).split('.')[0]);
  }
  return [...roots].filter((r) => r in DS_PACKAGES).map((r) => DS_PACKAGES[r]);
}
