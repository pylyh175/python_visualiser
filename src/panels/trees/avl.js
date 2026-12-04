/* ═══════════════ AVL Tree pane (2026-11-30 AVL design) ═══════════════
   The Binary Search Tree pane (makeTreePane in panels/bst.js) fed by
   panels/avlFacts.js: h / bf badges, frozen positions and arrowed links
   while a rotation runs, cut / new link marks, the ↻ / ↺ arrow, the None
   chip for an empty middle, and the rotation case badge. */

import { makeTreePane, BST_LEGEND } from './bst.js';
import { analyse, frameAt, treeFound } from './avlFacts.js';

const pane = makeTreePane({
  analyse, frameAt, treeFound, tabKey: 'tabAvl', bodyKey: 'avlBody', tabId: 'avl', announcedKey: 'avlAnnounced',
  top: 46,   // room for the rotation arrow above the root
  noTree: 'No AVL tree found — needs a class with root and nodes with left/right/height.',
  legend: [
    ...BST_LEGEND.filter(([cls]) => cls !== 'll-sw-arrow'),
    ['avl-sw-unbal', 'unbalanced (|bf| > 1)'],
    ['avl-sw-tall', 'taller side'],
    ['avl-sw-new', 'link made'],
    ['avl-sw-cut', 'link cut'],
    ['avl-sw-stale', 'stored height out of date'],
  ],
});
export const avlFound = pane.found;
export const renderAvlPanel = pane.render;
