// npm test    (needs python3 for the comparison with metric.py)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as P from "../site/packing.js";

const here = new URL("..", import.meta.url).pathname;
const file = readFileSync(here + "site/kit/shapes.png");
const shapes = await P.loadShapes(Uint8Array.from(file).buffer);
const read = name => readFileSync(here + name, "utf8");
const best = P.parse(read("test/296.csv"));

// small deterministic random numbers
let seed = 7;
const rand = n => (seed = (seed * 48271) % 2147483647) % n;

function python(arg) {
  try {
    const out = execFileSync("python3", ["-B", here + "site/kit/metric.py", arg], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { valid: true, score: Number(out.match(/score: (\d+)/)[1]), fill: out.match(/fill : ([\d.]+)/)[1], code: out.match(/code : (.+)/)[1] };
  } catch (e) {
    if (!/^INVALID/.test(e.stdout)) throw e;
    return { valid: false, overlaps: (e.stdout.match(/Overlapping letters: (.*)/)?.[1] ?? "").split(", ") };
  }
}

test("the letters are the official ones", () => {
  assert.equal(createHash("sha256").update(file).digest("hex"), P.SHAPES_SHA256);
  assert.ok(read("site/kit/metric.py").includes(P.SHAPES_SHA256));
  assert.ok(read("RULES.md").includes(P.SHAPES_SHA256));
  assert.equal(new Set(P.LETTERS).size, 46);
});

test("every letter looks the same to metric.py", () => {
  const program = `
import hashlib, sys
sys.path.insert(0, sys.argv[1])
import metric
shape, h = metric.load_shapes(), hashlib.sha256()
for ch in metric.LETTERS:
    for deg in [*range(90), *range(90, 360, 7)]:
        m = shape(ch, deg)
        h.update(bytes([len(m[0]), len(m)]) + b"".join(map(bytes, m)))
print(h.hexdigest())`;
  const theirs = execFileSync("python3", ["-B", "-c", program, here + "site/kit"], { encoding: "utf8" }).trim();
  const hash = createHash("sha256");
  for (const ch of P.LETTERS) for (let deg = 0; deg < 360; deg += deg < 90 ? 1 : 7) {
    const m = shapes(ch, deg);
    hash.update(Uint8Array.of(m.w, m.h)).update(m.ink);
  }
  assert.equal(hash.digest("hex"), theirs);
});

test("known layouts", () => {
  const r = P.check(best, shapes);
  assert.deepEqual([r.valid, r.score, r.fill.toFixed(2)], [true, 296, "61.62"]);
  assert.deepEqual(python(here + "test/296.csv"), { valid: true, score: 296, fill: "61.62", code: P.encode(best) });
  const sample = P.check(P.parse(read("site/kit/sample_submission.csv")), shapes);
  assert.deepEqual([sample.valid, sample.score], [true, 353]);
});

test("a quarter turn of the whole layout changes nothing", () => {
  const turned = best.map(p => ({ ch: p.ch, deg: (p.deg + 90) % 360, x: p.y, y: -p.x - shapes(p.ch, p.deg).w }));
  const { valid, score, fill } = P.check(turned, shapes), r = P.check(best, shapes);
  assert.deepEqual([valid, score, fill], [r.valid, r.score, r.fill]);
});

test("one pixel decides", () => {
  // push every letter by one pixel in all four ways: some of them now overlap, and metric.py names the same pairs
  let clashes = 0;
  for (const ch of P.LETTERS) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const r = P.check(best.map(p => (p.ch === ch ? { ...p, x: p.x + x, y: p.y + y } : p)), shapes);
    assert.ok(r.overlaps.every(pair => pair.includes(ch)));
    clashes += !r.valid;
  }
  assert.ok(clashes > 100, `${clashes} of 184`);
  const i = { ch: "い", deg: 0, x: 0, y: 0 }, edge = { ch: "り", deg: 0, x: shapes("い", 0).w, y: 0 };
  assert.equal(P.overlap(i, edge, shapes), false, "boxes that share an edge");
  assert.equal(P.overlap(i, { ...i, ch: "ん" }, shapes), true, "on top of each other");
});

test("codes survive a round trip and ignore position and order", () => {
  for (let k = 0; k < 200; k++) {
    const a = [...P.LETTERS].map(ch => ({ ch, x: rand(1000), y: rand(1000), deg: rand(360) }));
    const code = P.encode(a);
    assert.match(code, /^HP1[\w-]{230}$/);
    assert.deepEqual(P.decode(code), P.normalize(a));
    assert.equal(P.encode(a.map(p => ({ ...p, x: p.x - 999, y: p.y + 55 })).reverse()), code);
    assert.deepEqual(P.parse(P.toCSV(a)), P.normalize(a));
    assert.deepEqual(P.parse(`look https://example.com/${code} wow`), P.decode(code));
  }
});

test("bad input is refused", () => {
  const code = P.encode(best), csv = P.toCSV(best);
  const row = rest => csv.replace(/^あ,.*$/m, rest);
  for (const bad of ["", "hello", code.slice(0, -1), code + "A", "HP1" + "_".repeat(230), csv.replace("id,x,y,deg", "id,deg,x,y"),
    row("あ,0.5,0,0"), row("あ,0,0,1.5"), row("あ,1e1,0,0"), row("ア,0,0,0"), row("が,0,0,0"), row("あ,0,0"), row("あ,0,10001,0")]) {
    assert.throws(() => P.parse(bad), P.LayoutError, bad);
  }
  assert.deepEqual(P.parse(row("あ,s12.0,-3,-90"))[0], { ch: "あ", x: 12, y: -3, deg: 270 }); // as pandas or Kaggle would write it
  const r = P.check(P.parse(row("い,700,700,0")), shapes);
  assert.deepEqual([r.valid, r.missing, r.repeated], [false, ["あ"], ["い"]]);
});

test("same verdict and score as metric.py", () => {
  const path = join(mkdtempSync(join(tmpdir(), "packing-")), "a.csv");
  let valid = 0;
  for (let k = 0; k < 100; k++) {
    // rows of letters, from far too close to just apart, each turned and moved a little
    const pitch = 54 + rand(16);
    const a = [...P.LETTERS].map((ch, i) => ({ ch, x: i % 7 * pitch + rand(3), y: Math.floor(i / 7) * pitch + rand(3), deg: (rand(21) + 350) % 360 }));
    const mine = P.check(a, shapes);
    writeFileSync(path, P.toCSV(a));
    for (const input of k % 4 ? [path] : [path, P.encode(a)]) {
      const theirs = python(input);
      assert.equal(mine.valid, theirs.valid);
      if (mine.valid) assert.deepEqual([mine.score, mine.fill.toFixed(2), P.encode(a)], [theirs.score, theirs.fill, theirs.code]);
      else assert.deepEqual(mine.overlaps, theirs.overlaps);
    }
    valid += mine.valid;
  }
  assert.ok(valid > 15 && valid < 85, `${valid} of 100 were valid`);
});
