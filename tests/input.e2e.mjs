// The input() box: opens on the waiting line, continues the run, goes away when
// the run is abandoned. Drives the real app in headless Chromium (needs network).
//   node tests/input.e2e.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8776);
const SHOTS = process.env.SHOTS;   // folder for screenshots, optional
const server = spawn(process.env.PYTHON || 'python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const browser = await chromium.launch();
const errors = [];
let passed = 0;
const check = (cond, msg) => { assert.ok(cond, msg); passed++; console.log(`  ✓ ${msg}`); };

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => { errors.push('native popup: ' + d.message()); d.dismiss(); });
  await page.addInitScript(() => { try { localStorage.setItem('vizDsaMode', 'none'); } catch (e) { /* error page */ } });
  for (let i = 0; ; i++) {   // the server needs a moment to bind
    try { await page.goto(`http://127.0.0.1:${PORT}/index.html`); break; } catch (e) { if (i > 40) throw e; await page.waitForTimeout(250); }
  }
  await page.waitForFunction(() => !document.getElementById('btnVisualize').disabled, null, { timeout: 180000 });

  const look = () => page.evaluate(() => ({
    box: !document.getElementById('inputBar').hidden,
    prompt: document.getElementById('inputPrompt').textContent,
    focused: document.activeElement.id === 'inputField',
    status: document.getElementById('status').textContent,
    out: document.getElementById('outputBody').textContent.trim(),
    step: document.getElementById('stepLabel').textContent.replace(/\s+/g, ' ').trim(),
    nextOff: document.getElementById('btnNext').disabled,
  }));
  const idle = () => page.waitForFunction(() => /Python ready|Waiting for input/.test(document.getElementById('status').textContent), null, { timeout: 60000 });
  const visualize = async (code) => { if (code) await page.fill('#codeInput', code); await page.click('#btnVisualize'); await idle(); return look(); };
  const answer = async (text) => { await page.fill('#inputField', text); await page.press('#inputField', 'Enter'); await idle(); return look(); };
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

  console.log('Asking and answering');
  const TWO = 'print("start")\nname = input("Your name: ")\nage = int(input("Your age: "))\nprint("hi", name, age + 1)\n';
  let v = await visualize(TWO);
  check(v.box && v.prompt === 'Your name:' && v.focused, 'the box opens with the prompt and takes the cursor');
  check(v.status === 'Waiting for input…' && v.step === 'Step 2 / 2' && v.nextOff && v.out === 'start', 'the view stands on the waiting line');
  await shot('waiting');
  await page.fill('#inputField', 'ab');
  await page.press('#inputField', 'ArrowLeft');
  v = await look();
  check(v.step === 'Step 2 / 2', 'arrow keys in the box move its cursor, not the step');
  await page.click('#btnPrev');
  v = await look();
  check(v.step === 'Step 1 / 2' && v.box, 'the box stays while looking at an earlier step');
  v = await answer('Bob');
  check(v.box && v.prompt === 'Your age:' && v.out.endsWith('Your name: Bob') && v.step === 'Step 3 / 3', 'an answer leads to the next input()');
  v = await answer('41');
  check(!v.box && v.status.includes('Python ready') && v.step === 'Step 3 / 6', 'the finished run stays on the answered line');
  await page.click('#btnLast');
  v = await look();
  check(v.out === 'start\nYour name: Bob\nYour age: 41\nhi Bob 42', 'the output reads like a terminal');
  v = await visualize();
  check(v.box && v.prompt === 'Your name:', 'Visualize asks from the beginning again');

  console.log('Abandoning');
  await page.click('#btnEdit');
  v = await look();
  check(!v.box && v.status.includes('Python ready') && v.step === 'Step 0 / 0', 'Edit closes the box');
  await visualize();
  await page.focus('#codeInput');
  await page.keyboard.type('#');
  v = await look();
  check(!v.box && v.step === 'Step 0 / 0', 'typing in the code closes the box');
  await visualize(TWO);
  await page.evaluate(() => document.querySelector('#dsaOptions button[data-value="sorting.bubble-sort"]').click());
  v = await look();
  check(!v.box && v.step === 'Step 0 / 0', 'a mode switch closes the box');

  console.log('Algorithm mode');
  v = await visualize('def bubble_sort(arr):\n    n = len(arr)\n    for i in range(n):\n        for j in range(n - i - 1):\n            if arr[j] > arr[j + 1]:\n                arr[j], arr[j + 1] = arr[j + 1], arr[j]\n    return arr\nnums = [int(x) for x in input("Numbers: ").split()]\nprint(bubble_sort(nums))\n');
  check(v.box && v.prompt === 'Numbers:', 'the box opens in an algorithm mode');
  v = await answer('3 1 2');
  check(!v.box && v.out.includes('[1, 2, 3]') && await page.evaluate(() => document.querySelector('#outTabs button.active').id !== 'tabOut'), 'the visualiser takes over after the answer');
  await shot('sorted');

  console.log('Errors and random values');
  await page.evaluate(() => document.querySelector('#dsaOptions button[data-value="none"]').click());
  await visualize('n = int(input())\n');
  v = await answer('x');
  check(!v.box && v.out.includes('ValueError'), 'a bad value shows the program\'s error');
  const first = await visualize('import random\nimport numpy as np\nprint(random.random(), np.random.rand())\ninput("go")\ninput("again")\n');
  v = await answer('');
  check(first.out.length > 10 && v.out.startsWith(first.out.split('\n')[0]) && v.prompt === 'again', 'random values survive a rerun; an empty answer counts');

  console.log('Phone');
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(400);
  await visualize(TWO);
  await page.waitForTimeout(300);
  await shot('phone');
  check(await page.evaluate(() => {
    const f = document.getElementById('inputField').getBoundingClientRect();
    return f.top >= 0 && f.bottom <= document.getElementById('controlsPanel').getBoundingClientRect().top;
  }), 'the box is in view above the step dock');

  assert.deepEqual(errors, [], 'no page errors');
  console.log(`input.e2e: ${passed} checks passed`);
} finally {
  await browser.close();
  server.kill();
}
