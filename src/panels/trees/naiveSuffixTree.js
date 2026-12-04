/* ═══════════════ Naive suffix tree pane (2026-12-01 naive design) ═══════════════
   The Ukkonen pane's drawing (makeSuffixTreePane in panels/suffixTree.js) fed
   by panels/naiveSuffixTreeFacts.js: each suffix walked down from the root
   character by character, a new leaf or a split, edges that store copies,
   and a work chart of characters compared per suffix. */

import { makeSuffixTreePane } from './suffixTree.js';
import { analyse, frameAt, treeFound, NEEDS } from './naiveSuffixTreeFacts.js';

const pane = makeSuffixTreePane({
  analyse, frameAt, treeFound, noTree: NEEDS,
  tabKey: 'tabNaiveSuffixTree', bodyKey: 'naiveSuffixTreeBody', tabId: 'naive-suffix-tree', announcedKey: 'naiveSuffixTreeAnnounced',
  title: 'Suffix tree (naive)',
  legend: [
    ['bst-sw-active', 'curr'],
    ['nst-sw-path', 'path from the root'],
    ['nst-sw-match', 'matched character'],
    ['nst-sw-char', 'compared character'],
    ['nst-sw-bad', 'mismatch'],
    ['st-sw-new', 'new node'],
    ['st-sw-detached', 'detached for a moment'],
    ['nst-sw-ghost', 'missing edge'],
    ['bst-sw-err', 'invariant broken'],
  ],
});
export const naiveSuffixTreeFound = pane.found;
export const renderNaiveSuffixTreePanel = pane.render;
