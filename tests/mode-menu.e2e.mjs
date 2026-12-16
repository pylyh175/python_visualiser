// A main mode with sub-modes only opens its list: clicking it, or pressing
// Enter on it, picks nothing. Checks every main mode with a mouse, then the
// keyboard, a touch screen, and a main mode saved by an older version.
//   node tests/mode-menu.e2e.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { DSA_MODES } from '../src/config.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8774);
const URL_ = `http://127.0.0.1:${PORT}/index.html`;
const server = spawn(process.env.PYTHON || 'python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const browser = await chromium.launch();
let passed = 0;
const check = (cond, msg) => { assert.ok(cond, msg); passed++; console.log(`  ✓ ${msg}`); };

const parents = DSA_MODES.filter((m) => m.subModes && m.subModes.length);
const snap = (page) => page.evaluate(() => ({
  saved: localStorage.getItem('vizDsaMode'),
  label: document.getElementById('dsaLabel').textContent,
  code: document.getElementById('codeInput').value,
  flyouts: [...document.querySelectorAll('.dsa-submenu')].filter((x) => x.offsetParent).map((x) => x.parentElement.firstElementChild.textContent),
}));
const same = (a, b) => a.saved === b.saved && a.label === b.label && a.code === b.code;
const row = (page, label) => page.locator('#dsaOptions > li > button', { hasText: new RegExp(`^${label}$`) });

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  for (let i = 0; ; i++) {   // the server needs a moment to bind
    try { await page.goto(URL_); break; } catch (e) { if (i > 40) throw e; await page.waitForTimeout(250); }
  }

  console.log('Mouse');
  const start = await snap(page);
  await page.hover('#dsaTrigger');
  for (const m of parents) {
    await row(page, m.label).click();
    const s = await snap(page);
    check(same(s, start) && s.flyouts.join() === m.label, `clicking ${m.label} picks nothing and shows only its own list`);
  }
  await page.mouse.move(5, 700);
  check((await snap(page)).flyouts.length === 0 && !await page.locator('#dsaOptions').isVisible(), 'the menu closes when the pointer leaves');
  await page.hover('#dsaTrigger');
  await row(page, 'Sorting algorithm').click();
  await page.click('#dsaOptions button[data-value="sorting.bubble-sort"]');
  const picked = await snap(page);
  check(picked.saved === 'sorting.bubble-sort' && picked.label === 'Sorting algorithm › Bubble Sort' && /bubble/i.test(picked.code), 'a sub-mode is picked after a click on its main mode');

  console.log('Keyboard');
  await page.mouse.move(5, 700);
  await row(page, 'Recursion').evaluate((b) => { document.getElementById('dsaTrigger').focus(); b.focus(); });
  await page.keyboard.press('Enter');
  let s = await snap(page);
  check(same(s, picked) && s.flyouts.join() === 'Recursion', 'Enter on a main mode picks nothing, its list stays open');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  check((await snap(page)).saved === 'recursion.fibonacci', 'Tab then Enter picks the first sub-mode');

  console.log('Saved main mode');
  for (const id of ['sorting', 'dsa']) {
    await page.evaluate((v) => localStorage.setItem('vizDsaMode', v), id);
    await page.reload();
    s = await snap(page);
    check(s.saved === 'none' && s.label === '(none / normal run)', `a saved "${id}" starts as (none / normal run)`);
  }

  console.log('Touch');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const phone = await ctx.newPage();
  await phone.goto(URL_);
  await phone.tap('#dsaTrigger');
  await row(phone, 'Graphs').tap();
  s = await snap(phone);
  check(s.saved === 'none' && s.flyouts.join() === 'Graphs', 'a tap on a main mode opens its list and picks nothing');
  await phone.tap('#dsaOptions button[data-value="graph.bfs"]');
  check((await snap(phone)).saved === 'graph.bfs', 'a tap picks the sub-mode');
  console.log(`ok — ${passed} checks`);
} finally {
  await browser.close();
  server.kill();
}
