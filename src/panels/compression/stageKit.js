/* ═══════════════ Compression stage kit (DOM) ═══════════════
   What the panes of the Data Compression modes share: a stage with a top, a left and a
   right part (.huf-main, .huf-left and .huf-right in style.css), under one CSS zoom. */

// The sizes that style.css matches: the right column, a row of its table, the gap.
export const RIGHT = 300, ROW = 23, GAP = 24;

export const make = (c, ...kids) => { const el = document.createElement('div'); el.className = c; el.append(...kids); return el; };

// The stages of an item, to jump to: [{ name, step, state: 'now' | 'done' | 'todo' }].
export const tabsHtml = (stages) => stages.map((s, k) => `<button type="button" class="huf-stagetab huf-st-${s.state}" data-step="${s.step}"${s.state === 'now' ? ' aria-current="step"' : ''} title="${s.name} — click to jump to it"><i>${s.state === 'done' ? '✓' : stages.length > 1 ? k + 1 : '▸'}</i>${s.name}</button>`).join('<span class="huf-then">›</span>');

// In a pane that is too short for the stage: scroll what is between top and bottom (of the
// screen) into view, under the caption (which sticks, in style.css).
export function keepInView(v, top, bottom) {
  const { body } = v;
  if (body.scrollHeight <= body.clientHeight + 1) return;
  const box = body.getBoundingClientRect(), ceiling = v.caption.getBoundingClientRect().height + box.top;
  if (bottom > box.bottom) body.scrollTop += bottom - box.bottom;
  else if (top < ceiling) body.scrollTop -= ceiling - top;
}

// One zoom for the stage, ×1 to ×2: the largest view of the run, the left part beside the
// right one or above it, has to fit. need: W and H of the left part; right, the height of
// the right one; top(width), of what is above them; shrink, how far the left part may
// shrink to stay beside the right one; key, what all of it depends on. Returns the width
// the stage has, or null if nothing changed.
export function fitStage(v, h, need) {
  const t = v.track, cs = getComputedStyle(t), px = (k) => parseFloat(cs[k]) || 0;
  const w = t.clientWidth - px('paddingLeft') - px('paddingRight');
  // The track only grows past the pane by what overflows it: without that, the room it has.
  const room = t.offsetHeight - Math.max(0, v.body.scrollHeight - v.body.clientHeight) - px('paddingTop') - px('paddingBottom');
  const { W, H, right, top } = need, key = `${need.key}|${w}x${room}`;
  if (h.fitKey === key) return null;
  h.fitKey = key;
  const side = (z) => w / z >= W + GAP + RIGHT;
  const holds = (z) => side(z) ? top(w / z) + Math.max(H, right) <= room / z : w / z >= Math.max(W, RIGHT) && top(w / z) + H + GAP + right <= room / z;
  let z = 2;
  while (z > 1 && !holds(z)) z = Math.round(z * 20 - 1) / 20;
  h.stage.style.zoom = z === 1 ? '' : String(z);
  h.stage.classList.toggle('huf-stacked', w / z < W * (need.shrink || 1) + GAP + RIGHT);
  return w / z;
}
