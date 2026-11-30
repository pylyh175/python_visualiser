/* ═══════════════ Red-Black Tree pane (2026-11-30 RB design) ═══════════════
   The Binary Search Tree pane (makeTreePane in panels/bst.js) fed by
   panels/rbFacts.js: red / black nodes, bh badges, the rules strip, the
   case chain, the double black, parent-link flashes and the shared
   rotation visuals. */

import { makeTreePane, BST_LEGEND } from './bst.js';
import { analyse, frameAt, treeFound } from './rbFacts.js';

const pane = makeTreePane({
  analyse, frameAt, treeFound, tabKey: 'tabRbt', bodyKey: 'rbtBody', tabId: 'rbt', announcedKey: 'rbtAnnounced',
  top: 46,   // room for the rotation arrow above the root
  noTree: 'No Red-Black tree found — needs nodes with left/right and a color.',
  legend: [
    ...BST_LEGEND.filter(([cls]) => cls !== 'll-sw-arrow'),
    ['rb-sw-redred', 'red-red (rule 3)'],
    ['rb-sw-short', 'black heights differ (rule 4)'],
    ['rb-sw-db', 'double black'],
    ['avl-sw-new', 'link made'],
    ['avl-sw-cut', 'link cut'],
    ['rb-sw-up', 'parent link set'],
  ],
});
export const rbtFound = pane.found;
export const renderRbtPanel = pane.render;
