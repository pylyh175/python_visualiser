/* ═══════════════ The elements on a recursion mode's stage ═══════════════
   Things that move keep their element from step to step, under a key. */

// The element for a key, made when it is new: { el, at: where it was last put }.
export function elFor(map, key, cls, parent) {
  if (!map.has(key)) {
    const el = document.createElement('div');
    el.className = cls;
    parent.append(el);
    map.set(key, { el, at: null });
  }
  return map.get(key);
}

export function dropStale(map, keys) {
  for (const [key, { el }] of map) if (!keys.includes(key)) { el.remove(); map.delete(key); }
}

// A way to a place, for transform.
export const move = (p) => `translate(${p.x}px, ${p.y}px)`;
