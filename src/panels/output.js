/* ═══════════════ Output panel: render orchestration + output body ═══════════════ */

import { state, resetAnnounced } from '../state.js';
import { els } from '../dom.js';
import { escapeHtml } from '../utils.js';
import { renderEditor } from '../editor/render.js';
import { ensureStepVisible } from '../navigation/steps.js';
import { dsaFamily } from '../config.js';
import { renderVars } from './variables.js';
import { engagePointerPane, detectTwoPointers, clearDetectCache } from './two-pointers/twoPointers.js';
import { detectPalindrome } from './two-pointers/palindrome.js';
import { sortFor } from './sorting/sorts.js';
import { engageSortPane } from './sorting/sortPane.js';
import { dpFor } from './dp/dps.js';
import { engageDpPane } from './dp/dpPane.js';
import { hideOutTabsAll } from './kits/shared.js';
import { PANES, paneFor } from './panes.js';

// Master render: editor mirror, playback controls, all output-panel bodies.
// State changes come first (mode-change reset, one-time pane engage), so
// everything drawn below agrees on the same state.idx / state.outTab.
export function render() {
  syncOutFamily();
  engageActivePane();
  renderEditor();
  const total = state.steps.length;
  // "Step" is a hideable word: the phone dock shows just "3 / 20".
  els.stepLabel.innerHTML = `<span class="bt">Step </span>${total ? state.idx + 1 : 0} / ${total}`;
  // Playback controls are live whenever a trace exists — including terminal
  // states (successful final step, runtime error, limit stop) — so users can
  // revisit any recorded step; only a real edit resets the run.
  const playbackOn = state.steps.length > 0;
  els.first.disabled = els.prev.disabled = (state.idx <= 0 || !playbackOn);
  els.next.disabled = els.last.disabled = (state.idx >= total - 1 || !playbackOn);
  els.slider.max = String(Math.max(0, total - 1));
  els.slider.value = String(state.idx);
  els.slider.disabled = !playbackOn;
  // Auto-play obeys the same gating (grilled Q5); while playing the button
  // reads "⏸ Pause" and stays enabled — playbackOn is true whenever steps exist.
  els.play.disabled = !playbackOn;
  renderOutput();
  els.inputBar.hidden = state.waiting === null;
  els.inputPrompt.textContent = (state.waiting || '').trim() || 'Input:';
  renderVars();
  renderOutPanel();
  ensureStepVisible();
}

export function errorDisplayText() {
  // "Line N: …" prefix so the message matches the highlighted editor line.
  const where = state.programError && state.programError.line ? `Line ${state.programError.line}: ` : '';
  return where + (state.programError ? state.programError.text : '');
}

export function renderOutput() {
  if (!state.steps.length) {
    els.output.innerHTML = state.programError
      ? `<span class="err">${escapeHtml(errorDisplayText())}</span>`
      : '<span style="color:#9ca3af">(no output yet)</span>';
    return;
  }
  const step = state.steps[state.idx];
  // Static Output for every mode that has an algorithm tab (2026-11-06, user
  // report: "animation only in the algorithm's own tab, never the Output tab").
  // Keyed on the FAMILY (recursion / stack / two-pointers — including every
  // future family the registry gains) — not per sub-mode — so new algorithms
  // inherit this automatically. Only plain 'none' mode (no algorithm pane at
  // all) keeps the per-step print reveal.
  const hasAlgoTab = dsaFamily(state.dsaMode) !== 'none';
  let text = hasAlgoTab
    ? state.programOutput
    : (step.outLen != null ? state.programOutput.slice(0, step.outLen) : state.programOutput);
  if (text) text += '\n';
  if (state.idx === state.steps.length - 1 && state.programError) {
    text += `<span class="err">${escapeHtml(errorDisplayText())}</span>`;
  }
  if (state.idx === state.steps.length - 1 && state.stoppedRun) {
    text += '<span class="err">— execution stopped: step/time limit reached (too many steps)</span>';
  }
  // The selected pane's "no structure found" note (panes.js note field).
  const pane = paneFor(state.dsaMode);
  if (pane && pane.note && !pane.note[0]()) text += `<span class="${pane.note[2] || 'info'}">${pane.note[1]}</span>`;
  els.output.innerHTML = text || '<span style="color:#9ca3af">(no output yet)</span>';
  els.output.scrollTop = els.output.scrollHeight;
}

// Any DSA change (family OR sub-mode) resets the manual tab choice and the
// one-time announce latches. Idempotent: a no-op while the mode is unchanged.
function syncOutFamily() {
  if (state.outFam === state.dsaMode) return;
  state.outFam = state.dsaMode;
  state.outTab = 'out'; state.userTab = false;
  resetAnnounced();
  state.lastValidFrame = -1;   // a frozen frame never bleeds across sub-modes
  // A pointer pin names one algorithm's variables: a new mode starts on auto.
  if (state.pointerPin) { state.pointerPin = null; clearDetectCache(); }
}

// The two-pointer panes' one-time jump to their first detected step (and tab
// switch). Runs before render() draws anything — see engagePointerPane.
function engageActivePane() {
  if (state.waiting !== null) return;   // stay on the input() line; jump once the run is complete
  const sort = sortFor(state.dsaMode);
  if (sort) return engageSortPane(sort);
  const dp = dpFor(state.dsaMode);
  if (dp) return engageDpPane(dp);
  if (dsaFamily(state.dsaMode) !== 'two-pointers') return;
  switch (state.dsaMode) {
    case 'two-pointers.reverse-array-string':
      return engagePointerPane(detectTwoPointers, 'reverseAnnounced', 'reverse');
    case 'two-pointers.valid-palindrome':
      return engagePointerPane(detectPalindrome, 'palindromeAnnounced', 'palindrome');
    case 'two-pointers.container-with-most-water':
      return engagePointerPane(detectTwoPointers, 'containerAnnounced', 'container');
    case 'two-pointers.two-sum':
    case 'two-pointers.remove-duplicate':
      // Dedicated views since 2026-11-24: they open their tab like the
      // other sub-modes (the shared pane, labelled with the sub-mode name).
      return engagePointerPane(detectTwoPointers, 'twoPointersAnnounced', 'two-pointers');
    default:
      // Generic pane: jumps to the detected step but keeps the Output tab.
      return engagePointerPane(detectTwoPointers, 'twoPointersAnnounced');
  }
}

// The panel shows Output plus the one pane (panes.js) whose match() takes the
// selected DSA mode; blank mode or no trace → plain output without a tab bar.
// Any DSA change (family OR sub-mode — outFam stores the full id) resets the
// manual tab choice.
export function renderOutPanel() {
  syncOutFamily();
  const pane = paneFor(state.dsaMode);
  for (const p of PANES) {
    const on = p === pane;
    els[p.tabEl].hidden = !on;
    els[p.bodyEl].hidden = !on || (p.lazyBody && state.outTab !== p.tab);
    // Tab highlight follows the actual pane for EVERY out-tab (2026-11-06
    // container-finalized-bars design Q4); single site, so clicks and
    // auto-switches both land here.
    els[p.tabEl].classList.toggle('active', state.outTab === p.tab);
  }
  els.tabOut.classList.toggle('active', state.outTab === 'out');
  if (!state.steps.length || !pane) {
    hideOutTabsAll(state.dsaMode);
    return;
  }
  pane.render();
}

// Visualiser panes ask for a full re-render (e.g. a pointer pin changed)
// through an event, so they never import this module back.
document.addEventListener('viz:rerender', () => {
  if (state.steps.length && !state.runInProgress) render();
});
// The device class or window size changed (viewport.js): measured visuals
// (cell windows, bar scale, tree fit) recompute for the new size.
document.addEventListener('viz:viewport', () => {
  if (!state.runInProgress) render();
});

els.tabOut.addEventListener('click', () => {
  state.outTab = 'out';
  if (state.steps.length) state.userTab = true;   // manual choice sticks until the run resets
  renderOutPanel();
});
for (const p of PANES) {
  els[p.tabEl].addEventListener('click', () => {
    state.outTab = p.tab;
    if (state.steps.length) state.userTab = true;
    renderOutPanel();
  });
}
