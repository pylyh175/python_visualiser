// The line numbers stay put and readable when a long line scrolls sideways.
// The strip with the numbers and step arrows must look exactly the same at
// every sideways offset: no code, selection or step colour may show through it,
// and the numbers may not slide away at the far end. Both themes, plain and
// step-coloured rows.
//   node tests/gutter-scroll.e2e.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8773);
const server = spawn(process.env.PYTHON || 'python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
let passed = 0;
const check = (cond, msg) => { assert.ok(cond, msg); passed++; console.log(`  ✓ ${msg}`); };

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  for (let i = 0; ; i++) {   // the server needs a moment to bind
    try { await page.goto(`http://127.0.0.1:${PORT}/index.html`); break; } catch (e) { if (i > 40) throw e; await page.waitForTimeout(250); }
  }
  // Short and very long lines, enough of them to scroll down too.
  const code = Array.from({ length: 120 }, (_, i) => `value_${i} = ${i}  # ` + (i % 3 ? 'short' : 'long '.repeat(60))).join('\n');
  await page.fill('#codeInput', code);

  const scrollTo = (fx) => page.evaluate(async (fx) => {
    const t = document.querySelector('#codeInput');
    t.scrollTop = 0;
    t.scrollLeft = Math.round((t.scrollWidth - t.clientWidth) * fx);
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    return [t.scrollLeft, document.querySelector('#mirror').scrollLeft];
  }, fx);
  const box = await page.locator('#mirror').boundingBox();
  const strip = () => page.screenshot({ clip: { x: box.x, y: box.y, width: 68, height: 240 }, caret: 'hide' });

  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => {
      if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
      const t = document.querySelector('#codeInput');
      t.focus();
      t.select();   // a selection must stay out of the strip too
      // Step colours as renderEditor draws them, without needing a Python run.
      [['hl-current', 'arrow-prev'], ['hl-next', 'arrow-next'], ['hl-error', 'arrow-error']].forEach(([row, arrow], i) => {
        const el = document.querySelector('#mirror').children[i + 1];
        el.classList.add(row);
        el.querySelector('.arrow').classList.add(arrow);
        el.querySelector('.arrow').textContent = '▶';
      });
    }, theme);
    await page.waitForTimeout(400);   // colour transitions
    await scrollTo(0);
    const rest = await strip();
    for (const fx of [0.04, 0.5, 1]) {
      const [t, m] = await scrollTo(fx);
      check(t > 0 && t === m && rest.equals(await strip()), `${theme}, scrolled ${t}px: the number strip is unchanged`);
    }
  }

  // The caret follows to the end of a long line and back.
  await scrollTo(0);
  await page.evaluate(() => document.querySelector('#codeInput').setSelectionRange(0, 0));
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  const end = await page.evaluate(() => {
    const t = document.querySelector('#codeInput'), row = document.querySelector('#mirror').firstElementChild;
    const range = document.createRange();
    range.selectNodeContents(row);
    return range.getBoundingClientRect().right - (t.getBoundingClientRect().left + t.clientLeft + t.clientWidth);
  });
  check(end <= 0, 'End shows the last character of the line');
  await page.keyboard.press('Home');
  await page.waitForTimeout(100);
  check(await page.evaluate(() => document.querySelector('#codeInput').scrollLeft) === 0, 'Home scrolls all the way back');

  // The strip is still part of the editor for the mouse.
  await page.mouse.move(box.x + 20, box.y + 100);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(300);
  check(await page.evaluate(() => document.querySelector('#codeInput').scrollTop) > 0, 'the wheel scrolls the code from over the numbers');
  console.log(`ok — ${passed} checks`);
} finally {
  await browser.close();
  server.kill();
}
