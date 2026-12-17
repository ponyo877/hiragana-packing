// Moving letters by hand. Letters are solid: whatever a person does, a letter ends up beside the others, never on top of them.
import { bounds } from "./packing.js";
import { runs } from "./picture.js";

// taken(x, y): is there ink of any letter other than number i?
function others(layout, i, shapes) {
  const rest = layout.filter((_, k) => k !== i);
  if (!rest.length) return () => false;
  const b = bounds(rest, shapes), ink = new Uint8Array(b.w * b.h);
  for (const p of rest) {
    const at = (p.y - b.y0) * b.w + p.x - b.x0;
    runs(shapes(p.ch, p.deg), (y, from, to) => ink.fill(1, at + y * b.w + from, at + y * b.w + to));
  }
  return (x, y) => {
    x -= b.x0; y -= b.y0;
    return x >= 0 && y >= 0 && x < b.w && y < b.h && ink[y * b.w + x] === 1;
  };
}

// The pixels of a letter as x, y, x, y..., in an order that jumps around, so that a clash is found early.
const spots = new WeakMap();
function spotsOf(m) {
  let list = spots.get(m);
  if (!list) {
    const all = [];
    m.ink.forEach((on, k) => { if (on) all.push([k % m.w, Math.floor(k / m.w)]); });
    list = new Int16Array(all.length * 2);
    let step = Math.floor(all.length * .382) || 1;
    while (common(step, all.length) > 1) step++;
    all.forEach((_, k) => list.set(all[k * step % all.length], k * 2));
    spots.set(m, list);
  }
  return list;
}
const common = (a, b) => (b ? common(b, a % b) : a);

// free(x, y): can letter number i stand there, as it is turned now?
function freeFor(layout, i, shapes) {
  const taken = others(layout, i, shapes), list = spotsOf(shapes(layout[i].ch, layout[i].deg));
  return (x, y) => {
    for (let k = 0; k < list.length; k += 2) if (taken(x + list[k], y + list[k + 1])) return false;
    return true;
  };
}

// Whole steps (dx, dy) that are longer than r - 1 and at most r, the shortest first.
function ring(r) {
  const out = [];
  for (let x = -r; x <= r; x++) {
    const far = Math.floor(Math.sqrt(r * r - x * x));
    for (let y = far; y >= 0 && (r === 0 || x * x + y * y > (r - 1) ** 2); y--) {
      out.push([x, y]);
      if (y) out.push([x, -y]);
    }
  }
  return out.sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d);
}

// The free place nearest to where letter number i is now: {x, y}, or null when there is none within the limit.
// Without a limit there always is one, because the space around the layout is free.
export function nearest(layout, i, shapes, limit = Infinity) {
  const p = layout[i], free = freeFor(layout, i, shapes);
  for (let r = 0; r <= limit; r++) {
    for (const [dx, dy] of ring(r)) if (free(p.x + dx, p.y + dy)) return { x: p.x + dx, y: p.y + dy };
  }
  return null;
}

// How far letter number i can go in steps of (dx, dy), up to far, before it runs into another letter.
export function reach(layout, i, dx, dy, far, shapes) {
  const p = layout[i], free = freeFor(layout, i, shapes);
  if (!free(p.x, p.y)) return 1; // it came in on top of another letter: let it out
  let k = 0;
  while (k < far && free(p.x + dx * (k + 1), p.y + dy * (k + 1))) k++;
  return k;
}
