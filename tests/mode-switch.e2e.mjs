// Mode switch clears the previous run (Output + Variables + visualiser tab).
// Drives the real app in headless Chromium: starts `python -m http.server`
// in the repo, loads index.html (Pyodide comes from the CDN, so this needs
// network), visualises, switches modes and checks nothing stale survives.
//   node tests/mode-switch.e2e.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8771);
const server = spawn(process.env.PYTHON || 'python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const browser = await chromium.launch();
const errors = [];
let passed = 0;
const check = (cond, msg) => { assert.ok(cond, msg); passed++; console.log(`  ✓ ${msg}`); };

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Guarded: before the server binds, goto lands on Chrome's error page,
  // where localStorage access throws.
  await page.addInitScript(() => { try { localStorage.setItem('vizDsaMode', 'none'); } catch (e) { /* error page */ } });
  for (let i = 0; ; i++) {   // the server needs a moment to bind
    try { await page.goto(`http://127.0.0.1:${PORT}/index.html`); break; } catch (e) { if (i > 40) throw e; await page.waitForTimeout(250); }
  }
  await page.waitForFunction(() => !document.getElementById('btnVisualize').disabled, null, { timeout: 180000 });

  const pick = (id) => page.evaluate((v) => document.querySelector(`#dsaOptions button[data-value="${v}"]`).click(), id);
  const idle = () => page.waitForFunction(() => document.getElementById('status').textContent.includes('Python ready'), null, { timeout: 60000 });
  const visualize = async () => {
    await page.click('#btnVisualize');
    await idle();
    await page.waitForFunction(() => !/^\s*(Step\s*)?0 \/ 0/.test(document.getElementById('stepLabel').textContent), null, { timeout: 60000 });
  };
  const boxes = () => page.evaluate(() => ({
    out: document.getElementById('outputBody').textContent.trim(),
    vars: document.getElementById('varsBody').textContent.trim(),
    tabs: document.getElementById('outTabs').hidden,
    step: document.getElementById('stepLabel').textContent.replace(/\s+/g, ' ').trim(),
    code: document.getElementById('codeInput').value,
  }));
  const isCleared = (b) => b.out === '(no output yet)' && b.vars === 'Run some code first.' && b.tabs && /0 \/ 0$/.test(b.step);

  console.log('Queue → Recursion');
  await pick('dsa.queue');
  await visualize();
  let b = await boxes();
  check(b.out.includes('serve: A') && b.vars !== 'Run some code first.' && !b.tabs, 'Queue run fills Output, Variables and its tab');
  await pick('recursion.fibonacci');
  b = await boxes();
  check(isCleared(b), 'switching to Recursion empties Output, Variables and the tab bar');
  check(b.code.includes('def fib('), 'untouched Queue default swapped for the Recursion default');
  await visualize();
  b = await boxes();
  check(b.out.includes('8') && b.vars !== 'Run some code first.', 'Visualize after the switch fills both boxes again');

  console.log('Same mode re-picked');
  const before = b.out;
  await pick('recursion.fibonacci');
  b = await boxes();
  check(b.out === before && b.vars !== 'Run some code first.', 're-picking the active mode keeps the results');

  console.log('Sub-mode → sub-mode');
  await pick('two-pointers.two-sum');
  check(isCleared(await boxes()), 'Recursion → Two Sum clears');
  await visualize();
  check((await boxes()).out.includes('['), 'Two Sum run fills Output');
  await pick('two-pointers.remove-duplicate');
  check(isCleared(await boxes()), 'Two Sum → Remove Duplicate clears');

  console.log('Edited code + error message');
  await pick('none');
  await page.fill('#codeInput', 'x = 1\nprint(x / 0)\n');
  await visualize();
  b = await boxes();
  check(b.out.includes('ZeroDivisionError'), 'error run shows the error in Output');
  await pick('dsa.stack');
  b = await boxes();
  check(isCleared(b) && !b.out.includes('ZeroDivisionError'), 'switching clears the error message too');
  check(b.code.startsWith('x = 1'), 'edited code stays in the editor');

  console.log('Late result from an abandoned run');
  await page.fill('#codeInput', 'total = 0\nfor i in range(4000):\n    total += i\nprint("late", total)\n');
  await page.evaluate(() => {
    document.getElementById('btnVisualize').click();
    document.querySelector('#dsaOptions button[data-value="dsa.queue"]').click();
  });
  await idle();
  await page.waitForTimeout(300);
  b = await boxes();
  check(isCleared(b) && !b.out.includes('late'), 'a run started before the switch never fills the boxes');

  // Every ready mode from the dropdown: its default code shows exactly one
  // pane tab (panes.js registry), and clicking it shows only its body.
  console.log('Every pane');
  const modes = await page.evaluate(() => [...document.querySelectorAll('#dsaOptions button[data-value]')]
    // Planned modes may ship default code before their pane exists: skip them.
    .filter((x) => !x.disabled && x.dataset.value !== 'none' && !x.textContent.endsWith('(planned)')).map((x) => x.dataset.value));
  const defaults = await page.evaluate(async () => (await import('/src/defaultCode.js')).DSA_DEFAULT_CODE);
  const panes = () => page.evaluate(() => ({
    tabs: [...document.querySelectorAll('#outTabs button')].filter((x) => x.id !== 'tabOut' && x.id !== 'btnFocus' && !x.hidden).map((x) => x.id),
    bodies: [...document.querySelectorAll('[data-pane]')].filter((x) => !x.hidden).map((x) => x.id),
  }));
  const bad = [];
  let tried = 0;
  for (const m of modes) {
    if (!defaults[m]) continue;
    tried++;
    await pick(m);
    await page.fill('#codeInput', defaults[m]);
    await visualize();
    let p = await panes();
    if (p.tabs.length !== 1) { bad.push(`${m}: tabs ${p.tabs.join(',') || 'none'}`); continue; }
    await page.click(`#${p.tabs[0]}`);
    p = await panes();
    const filled = await page.evaluate((id) => document.getElementById(id).innerHTML.length > 0, p.bodies[0] || 'outputBody');
    if (p.bodies.length !== 1 || !filled) bad.push(`${m}: bodies ${p.bodies.join(',') || 'none'}`);
  }
  check(tried >= 15 && bad.length === 0, `${tried} modes each show one pane tab and one pane body${bad.length ? ': ' + bad.join(' | ') : ''}`);

  // Fit design (2026-12-01, Q1, Q8, Q15): Focus fills the window with the real
  // step controls on top, and there the whole final suffix tree fits (the
  // default split scrolls since the invariants and legend came back under it).
  console.log('Suffix tree fit and Focus');
  await pick('dsa.suffix-tree-ukkonen');
  await page.fill('#codeInput', defaults['dsa.suffix-tree-ukkonen']);
  await visualize();
  await page.click('#tabSuffixTree');
  await page.click('#btnLast');
  const step = () => page.textContent('#stepLabel');
  await page.click('#btnFocus');
  await page.waitForTimeout(300);
  const fit = await page.evaluate(() => { const sc = document.querySelector('#suffixTreeBody .bst-scroll'); return sc.scrollHeight <= sc.clientHeight + 1 && sc.scrollWidth <= sc.clientWidth + 1; });
  check(fit, 'in Focus the final suffix tree fits without scrolling');
  const on = await page.evaluate(() => ({
    focus: document.body.classList.contains('focus-out'),
    controls: document.getElementById('controlsPanel').parentElement.id,
    width: document.getElementById('outputPanel').getBoundingClientRect().width,
  }));
  const was = await step();
  await page.click('#btnPrev');
  check(on.focus && on.controls === 'outputPanel' && on.width >= 1390 && (await step()) !== was, 'Focus fills the window and its step bar steps');
  await page.keyboard.press('Escape');
  const off = await page.evaluate(() => ({ focus: document.body.classList.contains('focus-out'), controls: document.getElementById('controlsPanel').parentElement.id }));
  check(!off.focus && off.controls === 'left', 'Esc leaves Focus and puts the controls back');

  // BWT in Focus (2026-12-10 BWT focus fit design, Q13): the stage zooms past ×1, every
  // row of M shows without scrolling, and occ is a ruled grid with no box around a number.
  console.log('BWT fit in Focus');
  await pick('pattern-matching.bwt');
  await page.fill('#codeInput', defaults['pattern-matching.bwt']);
  await visualize();
  await page.click('#tabRec-bwt');
  await page.click('#btnLast');
  await page.click('#btnFocus');
  await page.waitForTimeout(300);
  const bwt = await page.evaluate(() => {
    const body = document.getElementById('recBody-bwt'), sc = body.querySelector('.bwt-scroll');
    const t = body.querySelector('.bwt-otab'), td = t && t.querySelector('tr:last-child td');
    return {
      zoom: Number(body.querySelector('.bwt-stage').style.zoom || 1),
      fits: sc.scrollHeight <= sc.clientHeight + 1 && body.scrollHeight <= body.clientHeight + 1,
      grid: !!td && getComputedStyle(t).borderCollapse === 'collapse' && getComputedStyle(td).borderRadius === '0px',
    };
  });
  check(bwt.zoom > 1, `in Focus the BWT stage zooms (×${bwt.zoom})`);
  check(bwt.fits, 'in Focus every row of M shows without scrolling');
  check(bwt.grid, 'occ is a ruled grid, with no box around a number');
  await page.keyboard.press('Escape');

  // Huffman in Focus (2026-12-11 Huffman design, Q15): the stage zooms past ×1 and all of
  // it shows without scrolling. A merge keeps the nodes it moves, so that they slide.
  console.log('Huffman in Focus');
  await pick('data-compression.huffman-coding');
  await page.fill('#codeInput', defaults['data-compression.huffman-coding']);
  await visualize();
  await page.click('#tabRec-huffman');
  await page.click('#btnFocus');
  const huffman = async (n) => {
    await page.evaluate((k) => document.dispatchEvent(new CustomEvent('viz:goto', { detail: k })), n);
    await page.waitForTimeout(600);
    return page.evaluate(() => {
      const body = document.getElementById('recBody-huffman'), stage = body.querySelector('.huf-stage');
      const old = window.hufNodes || [], nodes = [...body.querySelectorAll('.huf-node')];
      window.hufNodes = nodes;
      return {
        zoom: Number(stage.style.zoom || 1), fits: body.scrollHeight <= body.clientHeight + 1,
        nodes: nodes.length, kept: old.filter((el) => nodes.includes(el)).length, table: body.querySelectorAll('.huf-tab tr').length,
        left: Math.round(body.querySelector('.huf-right').getBoundingClientRect().left),
      };
    });
  };
  const pre = await huffman(111), post = await huffman(119), end = await huffman(529);
  check(pre.zoom > 1 && pre.zoom === post.zoom && post.zoom === end.zoom && pre.left === end.left, `in Focus the Huffman stage zooms, the same at every step (×${end.zoom})`);
  check(pre.fits && end.fits, 'in Focus all of it shows without scrolling');
  check(pre.nodes === 6 && post.nodes === 7 && post.kept === 6, 'a merge adds one node and keeps the others');
  check(end.nodes === 11 && end.table === 8, 'the finished tree and its table');
  await page.keyboard.press('Escape');

  // Elias omega in Focus (2026-12-11 Elias omega design): the stage zooms past ×1 and all
  // of it shows. The blocks of the stream merge when a decode starts, and its frame is one
  // element that slides.
  console.log('Elias omega in Focus');
  await pick('data-compression.elias-omega');
  await page.fill('#codeInput', defaults['data-compression.elias-omega']);
  await visualize();
  await page.click('#tabRec-elias-omega');
  await page.click('#btnFocus');
  const elias = async (n) => {
    await page.evaluate((k) => document.dispatchEvent(new CustomEvent('viz:goto', { detail: k })), n);
    await page.waitForTimeout(600);
    return page.evaluate(() => {
      const body = document.getElementById('recBody-elias-omega'), stage = body.querySelector('.eo-stage'), frame = body.querySelector('.eo-frame');
      const old = window.eoFrame, box = frame && frame.getBoundingClientRect(), bits = [...body.querySelectorAll('.eo-bit')].filter((el) => { const b = el.getBoundingClientRect(), x = (b.left + b.right) / 2; return box && x > box.left && x < box.right; });
      window.eoFrame = frame;
      return {
        zoom: Number(stage.style.zoom || 1), fits: body.scrollHeight <= body.clientHeight + 1, kept: !!frame && frame === old, framed: bits.map((el) => el.textContent).join(''),
        bits: body.querySelectorAll('.eo-bit').length, boxes: body.querySelectorAll('.eo-box').length, rows: body.querySelectorAll('.eo-row').length, word: [...body.querySelectorAll('.eo-comp')].map((el) => [...el.querySelectorAll('i')].map((b) => b.textContent).join('')).join(' '),
      };
    });
  };
  const enc = await elias(97), start = await elias(102), mid = await elias(171), back = await elias(206);
  check(enc.zoom > 1 && enc.zoom === mid.zoom && enc.fits && mid.fits, `in Focus the Elias omega stage zooms and fits (×${enc.zoom})`);
  check(enc.rows === 4 && enc.word === '0 01 0001 1000110001' && enc.boxes === 5 && enc.bits === 39, 'the codeword of 561, and five blocks in the stream');
  check(start.boxes === 0 && start.bits === 39, 'a decode starts from the bare bits');
  check(mid.kept && mid.framed === '10000' && mid.boxes === 3, 'one frame slides to the bits of 16');
  check(back.boxes === 5, 'all five codewords have their borders back');
  await page.keyboard.press('Escape');

  // LZ77 in Focus (2026-12-11 LZ77 design): the stage zooms past ×1 and all of it shows.
  // The two bands of the window are kept, so they slide. The steps: offset 6 of the fourth
  // tuple, the third tuple being decoded, the fourth done, the tuple that goes back too far.
  console.log('LZ77 in Focus');
  await pick('data-compression.lz77');
  await page.fill('#codeInput', defaults['data-compression.lz77']);
  await visualize();
  await page.click('#tabRec-lz77');
  await page.click('#btnFocus');
  const lz77 = async (n) => {
    await page.evaluate((k) => document.dispatchEvent(new CustomEvent('viz:goto', { detail: k })), n);
    await page.waitForTimeout(600);
    return page.evaluate(() => {
      const body = document.getElementById('recBody-lz77'), stage = body.querySelector('.lz-stage'), band = body.querySelector('.lz-win'), count = (s) => body.querySelectorAll(s).length;
      const kept = window.lzBand === band, boxes = [...body.querySelectorAll('.lz-svg > g > .lz-c')];
      window.lzBand = band;
      const a = band.getBoundingClientRect(), under = boxes.filter((el) => { const b = el.getBoundingClientRect(), x = (b.left + b.right) / 2; return x > a.left && x < a.right; }).map((el) => el.textContent).join('');
      return {
        zoom: Number(stage.style.zoom || 1), fits: body.scrollHeight <= body.clientHeight + 1, kept, window: band.style.opacity === '1' ? under : '',
        rows: count('.lz-row'), star: [...body.querySelectorAll('.lz-row-best .lz-rn')].map((el) => el.textContent).join(), blocks: count('.lz-block'), arcs: count('.lz-arc'), own: count('.lz-arc-own'), bad: count('.lz-c.lz-bad'), table: count('.lz-tab tr[data-step]'),
      };
    });
  };
  const look = await lz77(126), copy = await lz77(212), done = await lz77(225), reject = await lz77(953), seek = await lz77(68);
  check(look.zoom > 1 && look.zoom === copy.zoom && look.zoom === reject.zoom && look.fits && copy.fits && done.fits, `in Focus the LZ77 stage zooms and fits (×${look.zoom})`);
  check(look.rows === 6 && look.star === 'length 3 ★' && look.window === 'caacab' && look.blocks === 3 && look.table === 3, 'six offsets tried, the longest starred, over a window of six');
  check(seek.kept && seek.window === 'aac' && seek.rows === 3, 'one band slides back to the window of three');
  check(copy.rows === 0 && copy.window === '' && copy.arcs === 4 && copy.own === 1, 'a decode has arcs, one of them from its own copy');
  check(done.blocks === 3 && done.arcs === 3 && done.table === 5, 'three tuples have their borders back');
  check(reject.bad === 2 && reject.arcs === 0, 'a tuple that goes back too far: a red box before the text');
  await page.keyboard.press('Escape');

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log(`ok — ${passed} checks`);
} finally {
  await browser.close();
  server.kill();
}
