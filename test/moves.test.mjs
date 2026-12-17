// Letters are solid: no way of moving them by hand may leave one on top of another.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { nearest, reach } from "../site/moves.js";
import * as P from "../site/packing.js";

const here = new URL("..", import.meta.url).pathname;
const shapes = await P.loadShapes(Uint8Array.from(readFileSync(here + "site/kit/shapes.png")).buffer);
const best = P.parse(readFileSync(here + "test/296.csv", "utf8"));
const put = (layout, i, change) => layout.map((p, k) => (k === i ? { ...p, ...change } : p));
const clean = layout => P.check(layout, shapes).valid;
const middle = layout => { const b = P.bounds(layout, shapes); return [Math.round(b.x0 + b.w / 2), Math.round(b.y0 + b.h / 2)]; };

let seed = 11;
const rand = n => (seed = (seed * 48271) % 2147483647) % n;

test("dropping every letter on the same spot never stacks them", () => {
  let layout = best;
  for (let round = 0; round < 3; round++) for (let i = 0; i < 46; i++) {
    const [x, y] = middle(layout), m = shapes(layout[i].ch, layout[i].deg);
    const dropped = put(layout, i, { x: x - (m.w >> 1), y: y - (m.h >> 1) });
    layout = put(dropped, i, nearest(dropped, i, shapes));
    assert.ok(clean(layout), `${layout[i].ch} in round ${round}`);
  }
  assert.ok(P.check(layout, shapes).score >= 296);
});

test("the nearest free place is the nearest one", () => {
  for (let k = 0; k < 60; k++) {
    const i = rand(46), dropped = put(best, i, { x: best[i].x + rand(41) - 20, y: best[i].y + rand(41) - 20 });
    const p = dropped[i], spot = nearest(dropped, i, shapes), far = Math.hypot(spot.x - p.x, spot.y - p.y);
    let brute = Infinity;
    for (let x = -30; x <= 30; x++) for (let y = -30; y <= 30; y++) {
      if (Math.hypot(x, y) < brute && best.every((q, n) => n === i || !P.overlap({ ...p, x: p.x + x, y: p.y + y }, q, shapes))) brute = Math.hypot(x, y);
    }
    assert.equal(far, brute);
    assert.ok(far <= Math.hypot(best[i].x - p.x, best[i].y - p.y), "never farther than where it came from");
  }
});

test("thousands of random moves leave no overlap", () => {
  let layout = best, turnedBack = 0;
  for (let k = 0; k < 4000; k++) {
    const i = rand(46), p = layout[i];
    if (k % 3 === 0) { // drop it anywhere
      const b = P.bounds(layout, shapes), dropped = put(layout, i, { x: b.x0 + rand(b.w + 80) - 60, y: b.y0 + rand(b.h + 80) - 60 });
      layout = put(dropped, i, nearest(dropped, i, shapes));
    } else if (k % 3 === 1) { // turn it
      const turned = put(layout, i, { deg: rand(360) }), spot = nearest(turned, i, shapes, 16);
      if (spot) layout = put(turned, i, spot); else turnedBack++;
    } else { // push it
      const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][rand(4)], far = rand(2) ? 1 : 512, n = reach(layout, i, dx, dy, far, shapes);
      if (n < far || far === 1) layout = put(layout, i, { x: p.x + dx * n, y: p.y + dy * n });
    }
    assert.ok(layout.every((q, n) => n === i || !P.overlap(layout[i], q, shapes)), `move ${k}`);
  }
  assert.ok(clean(layout));
  assert.ok(turnedBack > 0);
});

test("a letter that came in on top of another one can be moved out", () => {
  const stacked = put(best, 3, { x: best[4].x, y: best[4].y, deg: best[4].deg });
  assert.equal(reach(stacked, 3, 1, 0, 1, shapes), 1);
  assert.ok(clean(put(stacked, 3, nearest(stacked, 3, shapes))));
});

test("a layout that breaks a rule has no score", () => {
  const twice = [...best.slice(1), { ...best[1], x: 900 }];
  for (const bad of [put(best, 0, { x: best[0].x - 1 }), best.slice(1), best.slice(0, 1), [], twice, best.map(p => ({ ...p, x: 0, y: 0 }))]) {
    const r = P.check(bad, shapes);
    assert.deepEqual([r.valid, r.score, r.fill], [false, null, null]);
  }
});
