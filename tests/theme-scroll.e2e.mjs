// Theme reveal keeps the editor where the user scrolled. The reveal draws a
// clone of the page; its scroll offsets used to be copied while the layer was
// display:none, so they were dropped and the clone showed line 1 for the whole
// animation. Checks every reveal frame against the live editor, at the top,
// middle, bottom and scrolled sideways, over two rounds of toggles.
//   node tests/theme-scroll.e2e.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8772);
const server = spawn(process.env.PYTHON || 'python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const browser = await chromium.launch();
let passed = 0;
const check = (cond, msg) => { assert.ok(cond, msg); passed++; console.log(`  ✓ ${msg}`); };

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  for (let i = 0; ; i++) {   // the server needs a moment to bind
    try { await page.goto(`http://127.0.0.1:${PORT}/index.html`); break; } catch (e) { if (i > 40) throw e; await page.waitForTimeout(250); }
  }
  await page.waitForSelector('#codeInput');
  // 400 lines, one of them far wider than the editor, so both axes scroll.
  const code = Array.from({ length: 400 }, (_, i) => `value_${i} = ${i}` + (i === 7 ? '  # ' + 'long '.repeat(80) : '')).join('\n');
  await page.fill('#codeInput', code);

  const cases = [['top', 0, 0], ['middle', 0.5, 0], ['bottom', 1, 0], ['sideways', 0.3, 0.6]];
  for (let round = 1; round <= 2; round++) {
    for (const [name, fy, fx] of cases) {
      const r = await page.evaluate(async ([fy, fx]) => {
        const frame = () => new Promise((res) => requestAnimationFrame(res));
        const t = document.querySelector('#codeInput');
        t.scrollTop = Math.round((t.scrollHeight - t.clientHeight) * fy);
        t.scrollLeft = Math.round((t.scrollWidth - t.clientWidth) * fx);
        t.dispatchEvent(new Event('scroll'));
        await frame(); await frame();
        const want = { top: t.scrollTop, left: t.scrollLeft };
        document.querySelector('#themeToggle').click();
        let shown = 0, bad = 0;
        while (document.querySelector('#themeToggle').disabled) {
          await frame();
          const w = document.querySelector('#themeWave');
          if (!w || w.style.display !== 'flex' || !w.firstElementChild) continue;
          shown++;
          for (const sel of ['#codeInput', '#mirror']) {
            const c = w.querySelector(sel), l = document.querySelector(sel);
            if (c.scrollTop !== l.scrollTop || c.scrollLeft !== l.scrollLeft) bad++;
          }
          if (t.scrollTop !== want.top || t.scrollLeft !== want.left) bad++;
        }
        return { want, shown, bad, after: { top: t.scrollTop, left: t.scrollLeft } };
      }, [fy, fx]);
      check(r.shown > 0 && r.bad === 0 && r.after.top === r.want.top && r.after.left === r.want.left,
        `round ${round}, ${name} (${r.want.top}/${r.want.left}): reveal matches the editor in all ${r.shown} frames`);
    }
  }
  console.log(`ok — ${passed} checks`);
} finally {
  await browser.close();
  server.kill();
}
