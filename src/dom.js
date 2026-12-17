/* ═══════════════ DOM element references ═══════════════ */

// Every element the app touches, resolved once. ES modules execute after the
// document is parsed (type="module" is deferred), so these all exist.
export const els = {
  status: document.getElementById('status'),
  themeToggle: document.getElementById('themeToggle'),
  mirror: document.getElementById('mirror'),
  textarea: document.getElementById('codeInput'),
  visualize: document.getElementById('btnVisualize'),
  edit: document.getElementById('btnEdit'),
  hint: document.querySelector('.hint'),
  main: document.querySelector('main'),
  divider: document.getElementById('divider'),
  vdivider: document.getElementById('vdivider'),
  right: document.getElementById('right'),
  first: document.getElementById('btnFirst'),
  prev: document.getElementById('btnPrev'),
  next: document.getElementById('btnNext'),
  last: document.getElementById('btnLast'),
  play: document.getElementById('btnPlay'),
  playSpeed: document.getElementById('playSpeed'),
  slider: document.getElementById('stepSlider'),
  stepLabel: document.getElementById('stepLabel'),
  output: document.getElementById('outputBody'),
  vars: document.getElementById('varsBody'),
  varsDisplayBtn: document.getElementById('varsDisplayBtn'),
  varsDisplayMenu: document.getElementById('varsDisplayMenu'),
  varsPanel: document.getElementById('varsPanel'),
  outTitle: document.getElementById('outTitle'),
  outTabs: document.getElementById('outTabs'),
  tabOut: document.getElementById('tabOut'),
  inputBar: document.getElementById('inputBar'),
  inputPrompt: document.getElementById('inputPrompt'),
  inputField: document.getElementById('inputField'),
  // Pane tab buttons and bodies (tabBheap, bheapBody, …) are created and
  // added here by panels/panes.js.
  // DSA dropdown (custom)
  dsaDropdown: document.getElementById('dsaDropdown'),
  dsaTrigger: document.getElementById('dsaTrigger'),
  dsaOptions: document.getElementById('dsaOptions'),
  dsaLabel: document.getElementById('dsaLabel'),
};
