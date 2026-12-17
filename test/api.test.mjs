// Starts the Worker with an empty ranking and talks to it over HTTP.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { inflateSync } from "node:zlib";
import * as P from "../site/packing.js";

const here = new URL("..", import.meta.url).pathname;
const shapes = await P.loadShapes(Uint8Array.from(readFileSync(here + "site/kit/shapes.png")).buffer);
const best = P.parse(readFileSync(here + "test/296.csv", "utf8"));
const sample = P.parse(readFileSync(here + "site/kit/sample_submission.csv", "utf8"));
// the sample with one letter taken far out to the right, so that every distance is another score
const far = (ch, x) => P.encode(sample.map(p => (p.ch === ch ? { ...p, x: 360 + x } : p)));

// One byte per pixel, from a PNG as card.js writes it.
function unpack(png) {
  let packed = [], width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString("latin1", at + 4, at + 8) === "IDAT") packed.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(packed)), data = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data[y * width + x] = raw[y * (width + 1) + x + 1] + (raw[y * (width + 1)] === 2 && y ? data[(y - 1) * width + x] : 0);
  }
  return { data, width };
}

const base = "http://localhost:8799", state = mkdtempSync(join(tmpdir(), "packing-"));
let server;
const enter = (code, name, more) => fetch(base + "/api/entries", { method: "POST", body: JSON.stringify({ code, name, ...more }) })
  .then(async r => ({ status: r.status, ...(await r.json()) }));

before(async () => {
  server = spawn("npx", ["cf", "dev", "--port", "8799", "--strictPort"], {
    cwd: here, env: { ...process.env, CI: "1", STATE: state }, stdio: "ignore", detached: true,
  });
  for (let i = 0; i < 120; i++) {
    if (await fetch(base + "/api/ranking").then(r => r.ok, () => false)) return;
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error("The Worker did not start");
});
after(() => process.kill(-server.pid));

test("layouts", async () => {
  const code = P.encode(best);
  const verdict = await fetch(`${base}/api/layouts/${code}`).then(r => r.json());
  assert.deepEqual(verdict, { code, ...P.check(best, shapes) });
  const picture = await fetch(`${base}/api/layouts/${code}.png`);
  assert.equal(picture.headers.get("content-type"), "image/png");
  const png = Buffer.from(await picture.arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  const html = await fetch(`${base}/${code}`).then(r => r.text());
  assert.match(html, new RegExp(`og:image" content="${base}/api/layouts/${code}.png"`));
  assert.match(html, /og:title" content="ひらがな46字を 296×296 px に"/);
  assert.match(await fetch(base).then(r => r.text()), new RegExp(`og:image" content="${base}/og.png"`)); // nobody has entered yet
  // every letter on one spot: no score anywhere, whatever the size
  const pile = P.encode(best.map(p => ({ ...p, x: 0, y: 0 }))), wide = P.encode(best.map((p, i) => ({ ...p, x: i ? 0 : 500, y: 0 })));
  const broken = await fetch(`${base}/api/layouts/${pile}`).then(r => r.json());
  assert.deepEqual([broken.valid, broken.score, broken.fill], [false, null, null]);
  const left = async code => { // what stands on the mat beside the square. Colors below 8 are the mat and its lines
    const { data, width } = unpack(Buffer.from(await fetch(`${base}/api/layouts/${code}.png`).then(r => r.arrayBuffer())));
    return Buffer.concat(Array.from({ length: 630 }, (_, y) => data.subarray(y * width, y * width + 530))).map(v => (v < 8 ? 0 : v)).toString("base64");
  };
  assert.ok(await left(pile) === await left(wide), "the same cross for every size");
  assert.ok(await left(pile) !== await left(code));
  const page = await fetch(`${base}/${pile}`).then(r => r.text());
  assert.match(page, /og:title" content="ひらがなパッキング 作りかけの配置"/);
  assert.doesNotMatch(page, /<meta[^>]*\d px/);
  for (const bad of ["HP1" + "_".repeat(230), code.slice(0, -5)]) {
    assert.match(await fetch(`${base}/${bad}`).then(r => r.text()), /og:title" content="ひらがなパッキング"/);
    assert.equal((await fetch(`${base}/api/layouts/${bad}`)).ok, false);
  }
});

test("ranking", async () => {
  const a = far("ん", 30), b = far("ん", 20);
  const bad = await enter(P.encode(best.map(p => (p.ch === "あ" ? { ...p, x: p.x - 9 } : p))), "Ann");
  assert.deepEqual([bad.status, bad.error, bad.overlaps.length > 0], [400, "rules", true]);
  assert.equal((await enter(a, "   ")).error, "name");
  assert.equal((await enter(a, "Ann", { post: "https://evil.example" })).error, "post");
  assert.deepEqual([(await enter(a, "Ann")).rank, (await enter(b, "Bob", { post: "https://twitter.com/bob/status/5?s=20" })).rank], [1, 1]);
  assert.equal((await enter(a, "Eve")).error, "taken");
  const tie = P.encode(P.decode(b).map(p => (p.ch === "ん" ? { ...p, y: p.y + 9 } : p))); // another layout of the same size
  assert.deepEqual([(await enter(tie, " ann ")).rank], [2]);
  const { ranking, history } = await fetch(base + "/api/ranking").then(r => r.json());
  assert.deepEqual(ranking.map(r => [r.name, r.code, r.post, r.entries]), [["Bob", b, "https://x.com/bob/status/5", 1], ["ann", tie, null, 2]]);
  assert.deepEqual(history.map(r => r.code), [b, a]); // a tie sets no record
  assert.deepEqual([history[0].until, history[1].until], [null, history[0].created_at]);

  // the front page shows the record, and changes with it
  const shown = () => fetch(base).then(r => r.text()).then(t => t.match(/og:image" content="([^"]+)"/)[1]);
  const picture = url => fetch(url).then(r => r.arrayBuffer()).then(b => Buffer.from(b).toString("base64"));
  const card = code => `${base}/api/layouts/${code}.png`, top = P.encode(best);
  assert.equal(await shown(), card(b) + "?crown");
  assert.equal(await picture(card(top) + "?crown"), await picture(card(top))); // no crown before it is entered
  assert.equal((await enter(top, "Cat")).rank, 1);
  assert.equal(await shown(), card(top) + "?crown");
  for (const code of [a, top]) assert.notEqual(await picture(card(code) + "?crown"), await picture(card(code)));
  assert.equal(await picture(card(tie) + "?crown"), await picture(card(tie))); // never a record

  let status;
  for (let i = 0; i < 12; i++) status = (await enter("x", "Ann")).status;
  assert.equal(status, 429);
});
