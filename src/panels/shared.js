/* ═══════════════ Output-panel shared helpers ═══════════════ */

import { state } from '../state.js';
import { els } from '../dom.js';

// Shared "no tab family" layout: plain output, all panels hidden, tab state
// reset. `mode` is recorded (full DSA id, matching state.outFam's semantics)
// so a later render with the same mode doesn't re-reset (and undo a manual
// tab choice) spuriously.
export function hideOutTabsAll(mode) {
    els.outTabs.hidden = true;
    els.outTitle.hidden = false;
    els.output.hidden = false;
    els.treeBody.hidden = true;
    els.stackBody.hidden = true;
    els.queueBody.hidden = true;
    els.cqueueBody.hidden = true;
    els.llistBody.hidden = true;
    els.htableBody.hidden = true;
    els.hchainBody.hidden = true;
    els.bstBody.hidden = true;
    els.avlBody.hidden = true;
    els.rbtBody.hidden = true;
    els.btreeBody.hidden = true;
    els.fibBody.hidden = true;
    els.trieBody.hidden = true;
    els.bheapBody.hidden = true;
    els.twoPtrsBody.hidden = true;
    els.reverseBody.hidden = true;
    els.palindromeBody.hidden = true;
    els.containerBody.hidden = true;
    state.outTab = 'out'; state.userTab = false;
    state.treeAnnounced = false; state.stackAnnounced = false; state.queueAnnounced = false;
    state.cqueueAnnounced = false;
    state.llistAnnounced = false;
    state.htableAnnounced = false;
    state.hchainAnnounced = false;
    state.bstAnnounced = false;
    state.avlAnnounced = false;
    state.rbtAnnounced = false;
    state.btreeAnnounced = false;
    state.fibAnnounced = false;
    state.trieAnnounced = false;
    state.bheapAnnounced = false;
    state.twoPointersAnnounced = false;
    state.reverseAnnounced = false;
    state.palindromeAnnounced = false;
    state.containerAnnounced = false;
    state.outFam = mode || 'none';
}