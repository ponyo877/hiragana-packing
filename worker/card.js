// Draws a layout as a PNG, the picture that link previews show. There are two looks:
// wide, 1200 x 630, with the logo and the side of the square, and a crown on a record. X crops large pictures to this shape
// square, 1200 x 1200, with nothing but the layout and its side
import { bounds } from "../site/packing.js";
import { CLASH, MAT, PAPER, colorize, runs } from "../site/picture.js";
import text from "./text.json";

// size of the picture, then the side of the square in it and the space above and to the left of it
const WIDE = { W: 1200, H: 630, SIDE: 570, EDGE: 30, LEFT: 600 };
const SQUARE = { W: 1200, H: 1200, SIDE: 1064, EDGE: 52, LEFT: 68 };
const INKS = [...PAPER, CLASH], WHITE = 1, GOLD = 2, BAD = 8; // ink 0 is the bare mat
const GRID = 4, GRID_50 = 5;

// Palette: 0 is the mat, 4 and 5 are grid lines, then 4 strengths of every ink over the mat.
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const over = (ink, share) => rgb(ink).map((v, k) => Math.round(v * share + rgb(MAT)[k] * (1 - share)));
const PALETTE = new Uint8Array(256 * 3);
for (let i = 0; i < 8; i++) PALETTE.set(over("#ffffff", { [GRID]: .1, [GRID_50]: .26 }[i] ?? 0), i * 3);
INKS.forEach((ink, i) => { for (let n = 1; n <= 4; n++) PALETTE.set(over(ink, n / 4), (8 + i * 4 + n - 1) * 3); });

// Five points and a band, tilted, with the middle of its foot at 0, 0.
const CROWN = [
  [[-62, -26], [62, -26], [74, -98], [35, -66], [0, -122], [-35, -66], [-74, -98]], [[-62, -18], [62, -18], [62, 0], [-62, 0]],
  ...[[-74, -100], [0, -126], [74, -100]].map(([x, y]) => Array.from({ length: 24 }, (_, k) => [x + 10 * Math.cos(k * Math.PI / 12), y + 10 * Math.sin(k * Math.PI / 12)])),
].map(ring => ring.map(([x, y]) => [x * Math.cos(.16) + y * Math.sin(.16), y * Math.cos(.16) - x * Math.sin(.16)]));

// Calls each(row, from, to) for every run of cells whose middle lies inside the outline.
// A point (x, y) of the outline is at cell (x * scale, (y + dy) * scale).
function spans(rings, dy, scale, height, each) {
  const rows = [];
  for (const ring of rings) {
    let [px, py] = ring.at(-1);
    for (const [qx, qy] of ring) {
      const x1 = px * scale, y1 = (py + dy) * scale - .5, x2 = qx * scale, y2 = (qy + dy) * scale - .5;
      [px, py] = [qx, qy];
      const slope = (x2 - x1) / (y2 - y1), end = Math.min(height, Math.ceil(Math.max(y1, y2)));
      for (let j = Math.max(0, Math.ceil(Math.min(y1, y2))); j < end; j++) (rows[j] ??= []).push(x1 + (j - y1) * slope);
    }
  }
  rows.forEach((xs, j) => {
    xs.sort((a, b) => a - b);
    for (let k = 0; k < xs.length; k += 2) each(j, Math.ceil(xs[k] - .5), Math.ceil(xs[k + 1] - .5));
  });
}

export async function card(layout, result, shapes, look) {
  const crown = look === "crown", square = look === "square", { W, H, SIDE, EDGE, LEFT } = square ? SQUARE : WIDE;
  // inks at twice the size, so that edges come out smooth
  const big = new Uint8Array(4 * W * H), row = 2 * W;
  const paint = (rings, dy, scale, ink, left = 0) => spans(rings, dy, scale * 2, 2 * H, (j, from, to) => {
    from = Math.max(0, from + left * 2); to = Math.min(row, to + left * 2);
    if (from < to) big.fill(ink, j * row + from, j * row + to);
  });

  const b = bounds(layout, shapes), scale = SIDE / Math.max(b.w, b.h), paper = colorize(layout, shapes);
  const cell = (start, k) => Math.ceil((start + k * scale) * 2 - .5);
  const stamp = (p, each) => runs(shapes(p.ch, p.deg), (y, from, to) => {
    const left = cell(LEFT, p.x - b.x0 + from), right = cell(LEFT, p.x - b.x0 + to), top = p.y - b.y0 + y;
    for (let j = cell(EDGE, top); j < cell(EDGE, top + 1); j++) each(j * row + left, j * row + right);
  });
  for (const p of layout) stamp(p, (from, to) => { for (let i = from; i < to; i++) big[i] = big[i] ? BAD : 1 + paper[p.ch]; });
  const write = (words, size, x, y, ink) => {
    const k = size / 64 / 256;
    for (const ch of words) {
      const [advance, rings] = text[ch];
      paint(rings, y / k, k, ink, x);
      x += Math.round(advance * k);
    }
    return x;
  };
  const length = (words, size) => [...words].reduce((sum, ch) => sum + text[ch][0], 0) / 64 / 256 * size;
  if (square) label(); else side();

  // the number under the square
  function label() {
    const digits = String(result.score), wide = length(digits, 60) + 12 + length("px", 34), y = EDGE + SIDE + 62;
    write("px", 34, write(digits, 60, Math.round((W - wide) / 2), y, WHITE) + 12, y, WHITE);
  }

  // the logo and the number, in the middle of the space on the left; link previews often cover the lowest 80 px
  function side() {
    const left = 44, width = 440, k = width / text.logo.width, tall = text.logo.height * k;
    const words = String(result.score ?? 296), wide = length(words, 1);
    const size = Math.min(crown ? 176 : 190, (width + 12) / wide), cap = size * .74;
    const gap = crown ? 152 : 76, top = Math.round((H - 14 - tall - gap - cap - 62) / 2), y = Math.round(top + tall + gap + cap);
    for (const rings of text.logo.letters) paint(rings, top / k, k, WHITE, left);
    if (result.valid) {
      const x = Math.round(left - 6 + (width + 12 - size * wide) / 2), end = write(words, size, x, y, WHITE);
      write("px", 56, end - 62, y + 50, WHITE);
      if (crown) for (const ring of CROWN) paint([ring], y - cap - 16, 1, GOLD, Math.round((x + end) / 2));
    } else { // no score, so no number: a cross
      const bar = [[-100, -17], [100, -17], [100, 17], [-100, 17]], c = Math.SQRT1_2;
      for (const s of [c, -c]) paint([bar.map(([x, y]) => [x * c - y * s, x * s + y * c])], y - cap / 2 + 20, 1, BAD, left + width / 2);
    }
  }

  // the mat, with a line every 10 px, stronger every 50
  const img = new Uint8Array(W * H), blank = new Uint8Array(W), step = 10 * scale;
  const lines = (from, length) => {
    const out = [];
    for (let k = Math.ceil(-from / step); from + k * step < length; k++) out.push([Math.round(from + k * step), k % 5 ? GRID : GRID_50]);
    return out;
  };
  for (const [x, tone] of lines(LEFT, W)) blank[x] = tone;
  for (let y = 0; y < H; y++) img.set(blank, y * W);
  for (const [y, tone] of lines(EDGE, H)) img.fill(tone, y * W, y * W + W);

  const pairs = new Uint16Array(big.buffer); // two inks side by side
  for (let y = 0, o = 0, up = 0; y < H; y++, up += W) {
    for (let x = 0; x < W; x++, o++, up++) {
      const top = pairs[up], low = pairs[up + W], a = top & 255, c = top >> 8;
      if (top === low && a === c) { if (a) img[o] = 7 + a * 4; continue; }
      const d = low & 255, e = low >> 8;
      // the ink that covers most of this pixel; a pixel shared by two letters gets darker, which draws the line between them
      let ink = 0, most = 0;
      for (const v of [a, c, d, e]) {
        const n = v ? (v === a) + (v === c) + (v === d) + (v === e) : 0;
        if (n > most) { ink = v; most = n; }
      }
      img[o] = 3 + ink * 4 + most;
    }
  }

  const box = (x, y, w, h) => { for (let j = y; j < y + h; j++) img.fill(7 + WHITE * 4, j * W + x, j * W + x + w); };
  const low = EDGE + SIDE, rim = 4;
  box(LEFT - rim, EDGE - rim, SIDE + 2 * rim, rim); box(LEFT - rim, low, SIDE + 2 * rim, rim);
  box(LEFT - rim, EDGE, rim, SIDE); box(LEFT + SIDE, EDGE, rim, SIDE);
  if (!square) { // the measure along its side
    const mx = LEFT - 46;
    box(mx - 18, EDGE - rim, 40, rim); box(mx - 18, low, 40, rim); box(mx, EDGE, rim, SIDE);
    for (let k = 0; k < 20; k++) { const half = Math.ceil(k * .55); box(mx + 2 - half, EDGE + k, 2 * half, 1); box(mx + 2 - half, low - 1 - k, 2 * half, 1); }
  }
  return png(img, W, H);
}

async function png(img, W, H) {
  // Every row starts with a filter byte. 2 stores the difference from the row above, which is mostly zeros.
  const raw = new Uint8Array((W + 1) * H);
  raw.set(img.subarray(0, W), 1);
  for (let y = 1, i = W, o = W + 1; y < H; y++) {
    raw[o++] = 2;
    for (let x = 0; x < W; x++, i++) raw[o++] = img[i] - img[i - W];
  }
  const packed = new Uint8Array(await new Response(
    new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, W); v.setUint32(4, H); head.set([8, 3, 0, 0, 0], 8);
  return new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk("IHDR", head), chunk("PLTE", PALETTE), chunk("IDAT", packed), chunk("IEND", new Uint8Array())]).arrayBuffer();
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function chunk(kind, body) {
  const out = new Uint8Array(body.length + 12), v = new DataView(out.buffer);
  v.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = kind.charCodeAt(i);
  out.set(body, 8);
  let c = 0xffffffff;
  for (let i = 4; i < body.length + 8; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
  v.setUint32(body.length + 8, (c ^ 0xffffffff) >>> 0);
  return out;
}
