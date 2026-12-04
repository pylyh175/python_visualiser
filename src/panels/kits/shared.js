/* ═══════════════ Output-panel shared helpers ═══════════════ */

import { state, resetAnnounced } from '../../state.js';
import { els } from '../../dom.js';

// Shared "no tab family" layout: plain output, all panels hidden, tab state
// reset. `mode` is recorded (full DSA id, matching state.outFam's semantics)
// so a later render with the same mode doesn't re-reset (and undo a manual
// tab choice) spuriously.
export function hideOutTabsAll(mode) {
    els.outTabs.hidden = true;
    els.outTitle.hidden = false;
    els.output.hidden = false;
    // Every pane body (panes.js marks them data-pane).
    for (const b of els.output.parentElement.querySelectorAll('[data-pane]')) b.hidden = true;
    state.outTab = 'out'; state.userTab = false;
    resetAnnounced();
    state.outFam = mode || 'none';
}