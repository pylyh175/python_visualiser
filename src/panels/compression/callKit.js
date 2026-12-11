/* ═══════════════ Compression kit (pure — no DOM, no state) ═══════════════
   What the facts modules of the Data Compression modes share: the calls of a trace, and
   the words of a caption. */

import { escapeHtml } from '../../utils.js';

// Every call of a named function: its steps, what it took and gave.
export function callsOf(steps) {
  const byId = new Map();
  steps.forEach((st, i) => {
    const stack = st.stack || [];
    stack.forEach((f, k) => {
      let c = byId.get(f.id);
      if (!c) {
        c = { id: f.id, fn: f.fn, sig: f.sig, args: f.args || {}, first: i, end: Infinity, exc: null, own: [], up: k ? byId.get(stack[k - 1].id) : null };
        byId.set(f.id, c);
      }
      if (k === stack.length - 1) c.own.push(i);
    });
    for (const r of st.ret || []) { const c = byId.get(r.id); if (c) Object.assign(c, { ret: r.value, end: i }); }
    // Told one step late, once the call has gone.
    for (const e of st.exc || []) { const c = byId.get(e.id); if (c) Object.assign(c, { exc: e.exc, end: stack.some((f) => f.id === e.id) ? i : i - 1 }); }
  });
  return [...byId.values()].filter((c) => !/^<|^__/.test(c.fn) && c.own.length);
}
export const inside = (c, outer) => { for (let x = c.up; x; x = x.up) if (x === outer) return true; return false; };
export const isBits = (x) => typeof x === 'string' && /^[01]+$/.test(x);

// The banner of a trace that ends inside a call: what it raised.
export function bannerOf(F, i) {
  if (i < F.steps.length - 1) return null;
  const ids = new Set((F.steps[i].stack || []).map((f) => f.id)), c = F.calls.find((y) => ids.has(y.id) && y.exc);
  return c ? `${c.fn}() raised ${c.exc}.` : null;
}

/* ---------- Elias omega (FIT3155 week 5, slide 23) ---------- */

export const binary = (n) => n.toString(2);

// The components of a number's codeword, from N to the front.
export function partsOf(n) {
  const parts = [binary(n)];
  while (parts.at(-1).length > 1) parts.push(`0${binary(parts.at(-1).length - 1).slice(1)}`);
  return parts;
}
export const codeOf = (n) => partsOf(n).reverse().join('');

/* ---------- the words ---------- */

// A character that would not show.
export const shown = (c) => ({ ' ': '␣', '\n': '⏎', '\t': '⇥' }[c] ?? c);

export const esc = (x) => escapeHtml(String(x));
export const bold = (x) => `<b>${esc(x)}</b>`;
export const warn = (t) => ` <span class="tp-cap-warn">${t}</span>`;
export const cut = (t, n) => ([...t].length > n ? `${[...t].slice(0, n - 1).join('')}…` : t);
export const cap = (t) => t[0].toUpperCase() + t.slice(1);
export const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
