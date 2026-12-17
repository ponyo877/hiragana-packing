// Hiragana Packing: rules, layout codes and scoring. kit/metric.py is the reference; the tests compare the two.
// Everything is a whole number of pixels or degrees, so every machine gives the same answer. No DOM in here.

export const LETTERS = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん";
export const SHAPES_SHA256 = "b6721684d1af25ac2df8f2b9fe73cf6b9457ba4d10f608bd7020a75f8e04ca22";
export const CODE_PREFIX = "HP1"; // Hiragana Packing, rules v1

const CELL = 72, SPAN = 1024, LIMIT = 10000;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const CODE_RE = /(?<![A-Za-z0-9_-])HP1([A-Za-z0-9_-]{230})(?![A-Za-z0-9_-])/;

// id names the problem and detail is the part of the input it is about. The page has the words for each id.
export class LayoutError extends Error {
  constructor(id, detail = "") {
    super(detail ? `${id}: ${detail}` : id);
    this.id = id;
    this.detail = detail;
  }
}

// ---- letters ----

// Unpacks shapes.png: one 72 x 72 cell per letter (down) and degree from 0 to 89 (across), 1 bit per pixel.
// The result, shapes(ch, deg), is {w, h, area, ink}: the turned letter cropped to its ink, one byte per pixel.
export async function loadShapes(png) {
  const view = new DataView(png), parts = [];
  for (let at = 8; at < png.byteLength; at += view.getUint32(at) + 12) {
    if (view.getUint32(at + 4) === 0x49444154) parts.push(new Uint8Array(png, at + 8, view.getUint32(at))); // IDAT
  }
  const bits = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  const row = 90 * CELL / 8 + 1; // the first byte of a row is its filter, always 0
  const cache = new Map();
  return (ch, deg) => {
    const key = ch + deg;
    let m = cache.get(key);
    if (!m) {
      const turns = Math.floor(deg / 90), left = deg % 90 * CELL, top = LETTERS.indexOf(ch) * CELL, last = CELL - 1;
      const at = (x, y) => { // a quarter turn counterclockwise takes (x, y) from (last - y, x)
        for (let k = 0; k < turns; k++) [x, y] = [last - y, x];
        x += left;
        return bits[(top + y) * row + 1 + (x >> 3)] >> (7 - (x & 7)) & 1;
      };
      let x0 = CELL, y0 = CELL, x1 = 0, y1 = 0;
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (at(x, y)) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
      }
      const w = x1 - x0, h = y1 - y0, ink = Uint8Array.from({ length: w * h }, (_, i) => at(x0 + i % w, y0 + Math.floor(i / w)));
      m = { w, h, ink, area: ink.reduce((a, b) => a + b, 0) };
      if (cache.size > 3000) cache.clear();
      cache.set(key, m);
    }
    return m;
  };
}

// ---- layouts: arrays of {ch, x, y, deg}; x and y are the left and top of the ink, y points down ----

export function bounds(layout, shapes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of layout) {
    const m = shapes(p.ch, p.deg);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + m.w);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y + m.h);
  }
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

// In the order of LETTERS and moved so the layout starts at (0, 0).
export function normalize(layout) {
  const x0 = Math.min(...layout.map(p => p.x)), y0 = Math.min(...layout.map(p => p.y));
  return layout
    .map(p => ({ ch: p.ch, x: p.x - x0, y: p.y - y0, deg: p.deg }))
    .sort((p, q) => LETTERS.indexOf(p.ch) - LETTERS.indexOf(q.ch));
}

// ---- layout code: "HP1", then 5 base64url characters per letter: deg * 2^20 + x * 2^10 + y ----

export function encode(layout) {
  let s = CODE_PREFIX;
  for (const p of normalize(layout)) {
    if (p.x >= SPAN || p.y >= SPAN) return null;
    const v = p.deg << 20 | p.x << 10 | p.y;
    for (const k of [24, 18, 12, 6, 0]) s += B64[(v >> k) & 63];
  }
  return s;
}

export function decode(code) {
  const [, body] = code.match(CODE_RE) ?? [];
  if (!body) throw new LayoutError("code");
  return [...LETTERS].map((ch, i) => {
    const v = [...body.slice(i * 5, i * 5 + 5)].reduce((n, c) => n * 64 + B64.indexOf(c), 0);
    if (v >> 20 >= 360) throw new LayoutError("code");
    return { ch, x: v >> 10 & 1023, y: v & 1023, deg: v >> 20 };
  });
}

// ---- input: a code, a link or post that contains one, or a CSV file ----

export function parse(text) {
  if (CODE_RE.test(text)) return decode(text);
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length || lines[0].replace(/\s/g, "") !== "id,x,y,deg") throw new LayoutError(/HP1/.test(text) ? "code" : "header");
  return lines.slice(1).map(line => {
    const [ch, ...rest] = line.split(",").map(s => s.trim());
    if (rest.length !== 3 || [...ch].length !== 1 || !LETTERS.includes(ch)) throw new LayoutError("row", line);
    if (!rest.every(s => /^s?-?\d{1,9}(\.0+)?$/.test(s))) throw new LayoutError("whole", line);
    const [x, y, deg] = rest.map(s => Number(s.replace("s", "")) + 0);
    if (Math.max(Math.abs(x), Math.abs(y)) > LIMIT) throw new LayoutError("far", line);
    return { ch, x, y, deg: (deg % 360 + 360) % 360 };
  });
}

export function toCSV(layout) {
  return "id,x,y,deg\n" + normalize(layout).map(p => `${p.ch},${p.x},${p.y},${p.deg}\n`).join("");
}

// ---- the check ----

// Do two letters share a pixel? Sharing only an edge is touching.
export function overlap(p, q, shapes) {
  const m = shapes(p.ch, p.deg), n = shapes(q.ch, q.deg);
  const x0 = Math.max(p.x, q.x), x1 = Math.min(p.x + m.w, q.x + n.w);
  const y0 = Math.max(p.y, q.y), y1 = Math.min(p.y + m.h, q.y + n.h);
  for (let y = y0; y < y1; y++) {
    let i = (y - p.y) * m.w + x0 - p.x, j = (y - q.y) * n.w + x0 - q.x;
    for (let x = x0; x < x1; x++, i++, j++) if (m.ink[i] && n.ink[j]) return true;
  }
  return false;
}

export function check(layout, shapes) {
  const seen = new Map();
  for (const p of layout) seen.set(p.ch, (seen.get(p.ch) ?? 0) + 1);
  const missing = [...LETTERS].filter(c => !seen.has(c));
  const repeated = [...LETTERS].filter(c => seen.get(c) > 1);
  const overlaps = [];
  layout.forEach((p, i) => layout.slice(i + 1).forEach(q => {
    if (overlap(p, q, shapes)) overlaps.push([p.ch, q.ch].sort().join(""));
  }));
  overlaps.sort();
  // A layout that breaks a rule has no score, so nothing can show one by mistake.
  const valid = !missing.length && !repeated.length && !overlaps.length;
  if (!valid) return { valid, score: null, fill: null, missing, repeated, overlaps };
  const { w, h } = bounds(layout, shapes), score = Math.max(w, h);
  const area = layout.reduce((a, p) => a + shapes(p.ch, p.deg).area, 0);
  return { valid, score, fill: area / score ** 2 * 100, missing, repeated, overlaps };
}
