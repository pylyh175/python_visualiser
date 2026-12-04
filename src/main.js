/* ═══════════════ Bootstrap: wire the modules and start the app ═══════════════ */

// Modules with side-effect wiring (event listeners, default editor text):
// importing them is what installs their behavior.
import './editor/input.js';
import './navigation/steps.js';
import './navigation/play.js';   // installs the play/pause + speed wiring
import './panels/output.js';
import './panels/two-pointers/twoPointers.js';
import './runner.js';
import './theme.js';
import './focus.js';     // the output panel's full-window Focus mode

// Explicit start-up calls.
import { init } from './pyodide.js';
import { render } from './panels/output.js';
import { initSplitter } from './splitters/horizontal.js';
import { initVarsSplitter } from './splitters/vertical.js';
import { initContainerResize } from './panels/two-pointers/container.js';
import { buildDsaMenu } from './dsa.js';
import { initDisplayOptions } from './panels/displayOptions.js';
import { initViewport } from './viewport.js';

initViewport();
render();
init();
initSplitter();
initVarsSplitter();
buildDsaMenu();
initDisplayOptions();
initContainerResize();
