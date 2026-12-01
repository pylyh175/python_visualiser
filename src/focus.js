/* ═══════════════ Focus mode (2026-12-01 suffix tree fit design, Q1, Q8–Q10) ═══════════════
   The ⛶ Focus button in the output tab bar makes the output panel fill the
   window. The real Execution-steps panel moves to the top of it, so no button
   is duplicated; on stacked layouts the bottom dock already floats above it
   and stays where it is. Not remembered across reloads; Esc or the button
   exits, and so does a run reset that hides the tab bar. */

import { els } from './dom.js';

const btn = document.getElementById('btnFocus');
const panel = document.getElementById('outputPanel');
const isOn = () => document.body.classList.contains('focus-out');
let home = null;   // where the controls panel lived before Focus

function placeControls() {
  const c = document.getElementById('controlsPanel');
  if (!c || c.classList.contains('dock') || c.parentElement === panel) return;
  home = c.parentElement;
  panel.prepend(c);
}

export function setFocus(on) {
  if (on === isOn()) return;
  document.body.classList.toggle('focus-out', on);
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '✕ Exit focus' : '⛶ Focus';
  const c = document.getElementById('controlsPanel');
  if (on) placeControls();
  else if (c && c.parentElement === panel) (home || document.getElementById('left')).appendChild(c);
  // Measured visuals refit for the new size (output.js re-renders on this).
  document.dispatchEvent(new CustomEvent('viz:viewport', { detail: { classChanged: false } }));
}

if (btn && panel) {
  btn.addEventListener('click', () => setFocus(!isOn()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOn()) setFocus(false); });
  // A stacked → split change while in Focus puts the panel back in #left: fetch it again.
  document.addEventListener('viz:viewport', () => { if (isOn()) placeControls(); });
  new MutationObserver(() => { if (els.outTabs.hidden) setFocus(false); }).observe(els.outTabs, { attributes: true, attributeFilter: ['hidden'] });
}
