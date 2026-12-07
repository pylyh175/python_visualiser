/* ═══════════════ Output-panel pane registry ═══════════════
   One entry per algorithm pane. output.js loops over this list for tab
   show/hide, the active highlight, tab clicks, the render dispatch and the
   "no structure found" note — adding a visualiser is one entry here plus its
   own files. Each entry's tab button and body div are created below (ids kept
   from the old static index.html, so els.tabBheap / els.bheapBody and the CSS
   still work). The pane's one-time auto-switch latch, state.<x>Announced, is
   cleared by resetAnnounced() (state.js) — no per-mode reset lines needed.

   tab      state.outTab value while the pane is showing
   label    tab button text
   tabEl    els key + DOM id of the tab button
   bodyEl   els key + DOM id of the pane body
   match    (dsaMode) → is this the pane for the selected mode? Exactly one
            entry may match a mode.
   render   draws the pane
   note     optional [found(), text, class]: printed under Output when found()
            is false
   lazyBody optional: the body stays hidden until its tab is active
   cls      optional class on the body (sorting panes: sort-bars) */

import { state } from '../state.js';
import { els } from '../dom.js';
import { dsaFamily, dsaEntryById } from '../config.js';
import { renderTree, recursionSeenUpTo } from './recursion.js';
import { renderStack } from './linear/stack.js';
import { renderQueuePanel, queueFound } from './linear/queue.js';
import { renderCQueuePanel } from './linear/cqueue.js';
import { renderLListPanel, llistFound } from './linear/linkedlist.js';
import { renderHTablePanel, htableFound } from './hashing/hashtable.js';
import { renderHChainPanel, hchainFound } from './hashing/chaining.js';
import { renderBstPanel, bstFound } from './trees/bst.js';
import { renderAvlPanel, avlFound } from './trees/avl.js';
import { renderRbtPanel, rbtFound } from './trees/rbt.js';
import { renderBtreePanel, btreeFound } from './trees/btree.js';
import { renderFibPanel, fibFound } from './heaps/fibheap.js';
import { renderTriePanel, trieVizFound } from './trees/trie.js';
import { renderSuffixTreePanel, suffixTreeVizFound } from './trees/suffixTree.js';
import { NEEDS as SUFFIX_TREE_NEEDS } from './trees/suffixTreeFacts.js';
import { renderNaiveSuffixTreePanel, naiveSuffixTreeFound } from './trees/naiveSuffixTree.js';
import { NEEDS as NAIVE_SUFFIX_TREE_NEEDS } from './trees/naiveSuffixTreeFacts.js';
import { renderBheapPanel, bheapFound } from './heaps/bheap.js';
import { renderTwoPointersPanel } from './two-pointers/twoPointers.js';
import { renderReversePanel } from './two-pointers/reverse.js';
import { renderPalindromePanel } from './two-pointers/palindrome.js';
import { renderContainerPanel } from './two-pointers/container.js';
import { SORTS } from './sorting/sorts.js';
import { renderSortPane, sortIds } from './sorting/sortPane.js';
import { DPS } from './dp/dps.js';
import { renderDpPane, dpIds } from './dp/dpPane.js';
import { renderBfsPanel, bfsFound } from './graphs/bfs.js';
import { NEEDS as BFS_NEEDS } from './graphs/bfsFacts.js';
import { renderDfsPanel, dfsFound } from './graphs/dfs.js';
import { NEEDS as DFS_NEEDS } from './graphs/dfsFacts.js';
import { renderDijkstraPanel, dijkstraFound } from './graphs/dijkstra.js';
import { NEEDS as DIJKSTRA_NEEDS } from './graphs/dijkstraFacts.js';
import { renderKahnPanel, kahnFound } from './graphs/kahn.js';
import { NEEDS as KAHN_NEEDS } from './graphs/kahnFacts.js';
import { renderPrimPanel, primFound } from './graphs/prim.js';
import { NEEDS as PRIM_NEEDS } from './graphs/primFacts.js';
import { renderKruskalPanel, kruskalFound } from './graphs/kruskal.js';
import { NEEDS as KRUSKAL_NEEDS } from './graphs/kruskalFacts.js';
import { renderFloydPanel, floydFound } from './graphs/floyd.js';
import { NEEDS as FLOYD_NEEDS } from './graphs/floydFacts.js';

const fam = (f) => (mode) => dsaFamily(mode) === f;
const REVERSE = 'two-pointers.reverse-array-string';
const PALINDROME = 'two-pointers.valid-palindrome';
const CONTAINER = 'two-pointers.container-with-most-water';

export const PANES = [
  { tab: 'two-pointers', label: 'Two Pointers', tabEl: 'tabTwoPtrs', bodyEl: 'twoPtrsBody', render: renderTwoPointersPanel,
    match: (m) => dsaFamily(m) === 'two-pointers' && m !== REVERSE && m !== PALINDROME && m !== CONTAINER },
  { tab: 'reverse', label: 'Reverse Array/String', tabEl: 'tabReverse', bodyEl: 'reverseBody', render: renderReversePanel, match: (m) => m === REVERSE },
  { tab: 'palindrome', label: 'Valid Palindrome', tabEl: 'tabPalindrome', bodyEl: 'palindromeBody', render: renderPalindromePanel, match: (m) => m === PALINDROME },
  { tab: 'container', label: 'Container With Most Water', tabEl: 'tabContainer', bodyEl: 'containerBody', render: renderContainerPanel, match: (m) => m === CONTAINER, lazyBody: true },
  // Every registered sort (sorts.js): one generic pane each (sortPane.js).
  ...SORTS.map((s) => ({
    tab: s.tab, label: dsaEntryById(s.id).label, ...sortIds(s), cls: 'sort-bars',
    render: () => renderSortPane(s), match: (m) => m === s.id,
  })),
  // Every registered DP problem (dps.js): one generic pane each (dpPane.js).
  ...DPS.map((d) => ({
    tab: d.tab, label: dsaEntryById(d.id).label, ...dpIds(d), cls: 'dp-pane',
    render: () => renderDpPane(d), match: (m) => m === d.id,
  })),
  // Recursion verdict is about THE CODE, so it scans the whole trace (2026-11-03-dsa-mode-gating-design.md).
  { tab: 'tree', label: 'Recursion', tabEl: 'tabTree', bodyEl: 'treeBody', render: renderTree, match: fam('recursion'),
    note: [() => recursionSeenUpTo(state.steps.length - 1), 'No recursion detected in this code.', 'err'] },
  // Muted note only once the source scan ran (2026-11-03-stack-visualiser-design.md, call 5).
  { tab: 'stack', label: 'Stack', tabEl: 'tabStack', bodyEl: 'stackBody', render: renderStack, match: fam('stack'),
    note: [() => !state.stackScan || state.stackScan.found, 'No Stack found — needs a class with push() and pop().'] },
  { tab: 'queue', label: 'Queue', tabEl: 'tabQueue', bodyEl: 'queueBody', render: renderQueuePanel, match: fam('queue'),
    note: [queueFound, 'No Queue found — needs a class with an array plus front and rear indices.'] },
  { tab: 'cqueue', label: 'Circular Queue', tabEl: 'tabCQueue', bodyEl: 'cqueueBody', render: renderCQueuePanel, match: fam('circular queue'),
    note: [queueFound, 'No Circular Queue found — needs a class with an array plus front and rear indices.'] },
  { tab: 'llist', label: 'Linked List', tabEl: 'tabLList', bodyEl: 'llistBody', render: renderLListPanel, match: fam('linked-list'),
    note: [llistFound, 'No Linked List found — needs a class whose head points at nodes with next and data.'] },
  { tab: 'htable', label: 'Hash Table', tabEl: 'tabHTable', bodyEl: 'htableBody', render: renderHTablePanel, match: fam('hash-table-linear-probe'),
    note: [htableFound, 'No Hash Table found — needs a class whose array holds None or (key, value) pairs.'] },
  { tab: 'hchain', label: 'Hash Table (Chaining)', tabEl: 'tabHChain', bodyEl: 'hchainBody', render: renderHChainPanel, match: fam('hash-table-separate-chaining'),
    note: [hchainFound, 'No chained Hash Table found — needs a class whose array holds None or the first Node (key, value, next) of a chain.'] },
  { tab: 'bst', label: 'Binary Search Tree', tabEl: 'tabBst', bodyEl: 'bstBody', render: renderBstPanel, match: fam('binary-search-tree'),
    note: [bstFound, 'No Binary Search Tree found — needs a class with root and nodes with left/right.'] },
  { tab: 'avl', label: 'AVL Tree', tabEl: 'tabAvl', bodyEl: 'avlBody', render: renderAvlPanel, match: fam('avl-tree'),
    note: [avlFound, 'No AVL tree found — needs a class with root and nodes with left/right/height.'] },
  { tab: 'rbt', label: 'Red-Black Tree', tabEl: 'tabRbt', bodyEl: 'rbtBody', render: renderRbtPanel, match: fam('red-black-tree'),
    note: [rbtFound, 'No Red-Black tree found — needs nodes with left/right and a color.'] },
  { tab: 'btree', label: 'B-Tree', tabEl: 'tabBtree', bodyEl: 'btreeBody', render: renderBtreePanel, match: fam('b-tree'),
    note: [btreeFound, 'No B-tree found — needs a class with root and t, and nodes with keys and children lists.'] },
  { tab: 'fib', label: 'Fibonacci Heap', tabEl: 'tabFib', bodyEl: 'fibBody', render: renderFibPanel, match: fam('fibonacci-heap'),
    note: [fibFound, 'No Fibonacci heap found — needs a class with min_node, and nodes with key, degree, child, left and right.'] },
  { tab: 'trie', label: 'Trie', tabEl: 'tabTrie', bodyEl: 'trieBody', render: renderTriePanel, match: fam('trie'),
    note: [trieVizFound, 'No trie found — needs a class with root, and nodes with children and an end-of-word flag.'] },
  { tab: 'naive-suffix-tree', label: 'Suffix Tree', tabEl: 'tabNaiveSuffixTree', bodyEl: 'naiveSuffixTreeBody', render: renderNaiveSuffixTreePanel, match: fam('suffix-tree'),
    note: [naiveSuffixTreeFound, NAIVE_SUFFIX_TREE_NEEDS] },
  { tab: 'suffix-tree', label: 'Suffix Tree (Ukkonen)', tabEl: 'tabSuffixTree', bodyEl: 'suffixTreeBody', render: renderSuffixTreePanel, match: fam('suffix-tree-ukkonen'),
    note: [suffixTreeVizFound, SUFFIX_TREE_NEEDS] },
  { tab: 'bheap', label: 'Binary Heap', tabEl: 'tabBheap', bodyEl: 'bheapBody', render: renderBheapPanel, match: fam('binary-heap'),
    note: [bheapFound, 'No binary heap found — needs a class with a list attribute such as heap.'] },
  { tab: 'bfs', label: 'BFS', tabEl: 'tabBfs', bodyEl: 'bfsBody', render: renderBfsPanel, match: (m) => m === 'graph.bfs', cls: 'graph-pane',
    note: [bfsFound, BFS_NEEDS] },
  { tab: 'dfs', label: 'DFS', tabEl: 'tabDfs', bodyEl: 'dfsBody', render: renderDfsPanel, match: (m) => m === 'graph.dfs', cls: 'graph-pane',
    note: [dfsFound, DFS_NEEDS] },
  { tab: 'dijkstra', label: 'Dijkstra', tabEl: 'tabDijkstra', bodyEl: 'dijkstraBody', render: renderDijkstraPanel, match: (m) => m === 'graph.dijkstra', cls: 'graph-pane',
    note: [dijkstraFound, DIJKSTRA_NEEDS] },
  { tab: 'kahn', label: 'Kahn', tabEl: 'tabKahn', bodyEl: 'kahnBody', render: renderKahnPanel, match: (m) => m === 'graph.kahns', cls: 'graph-pane',
    note: [kahnFound, KAHN_NEEDS] },
  { tab: 'prim', label: 'Prim', tabEl: 'tabPrim', bodyEl: 'primBody', render: renderPrimPanel, match: (m) => m === 'graph.prim', cls: 'graph-pane',
    note: [primFound, PRIM_NEEDS] },
  { tab: 'kruskal', label: 'Kruskal', tabEl: 'tabKruskal', bodyEl: 'kruskalBody', render: renderKruskalPanel, match: (m) => m === 'graph.kruskal', cls: 'graph-pane',
    note: [kruskalFound, KRUSKAL_NEEDS] },
  { tab: 'floyd', label: 'Floyd-Warshall', tabEl: 'tabFloyd', bodyEl: 'floydBody', render: renderFloydPanel, match: (m) => m === 'graph.floyd-warshall', cls: 'graph-pane',
    note: [floydFound, FLOYD_NEEDS] },
];

// The pane for a DSA mode, or undefined (plain output, no tab bar).
export const paneFor = (mode) => PANES.find((p) => p.match(mode));

// Tab buttons go after the Output tab, bodies after the Output body.
for (const p of PANES) {
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.id = p.tabEl;
  tab.textContent = p.label;
  tab.hidden = true;
  els.outTabs.append(tab);
  const body = document.createElement('div');
  body.id = p.bodyEl;
  body.dataset.pane = p.tab;
  if (p.cls) body.className = p.cls;
  body.hidden = true;
  els.output.parentElement.append(body);
  els[p.tabEl] = tab;
  els[p.bodyEl] = body;
}
