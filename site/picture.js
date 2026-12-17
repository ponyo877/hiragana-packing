// What a layout looks like. Shared by the page and the Worker.
import { LETTERS, bounds } from "./packing.js";

export const MAT = "#1d3566", CLASH = "#f03a2d";
export const PAPER = ["#ffffff", "#ffd23f", "#ff93a8", "#8fd3ff", "#ff9d4d", "#c8b6ff", "#cdeb6b"];

// Calls each(row, from, to) for every run of ink in a letter.
export function runs(m, each) {
  for (let y = 0, i = 0; y < m.h; y++) {
    for (let x = 0, from = -1; x <= m.w; x++) {
      const on = x < m.w && m.ink[i + x];
      if (on && from < 0) from = x;
      if (!on && from >= 0) { each(y, from, x); from = -1; }
    }
    i += m.w;
  }
}

// Give neighbors different papers. The same layout always gets the same colors.
export function colorize(list, shapes) {
  const b = bounds(list, shapes), { w, h } = b, N = LETTERS.length;
  const grid = new Int8Array(w * h).fill(-1); // which letter owns each pixel
  for (const p of list) {
    const id = LETTERS.indexOf(p.ch), at = (p.y - b.y0) * w + p.x - b.x0;
    runs(shapes(p.ch, p.deg), (y, from, to) => grid.fill(id, at + y * w + from, at + y * w + to));
  }
  const near = Array.from({ length: N }, () => new Int32Array(N));
  for (const [dx, dy] of [[1, 0], [0, 1], [2, 0], [0, 2], [2, 2], [-2, 2], [4, 0], [0, 4]]) {
    for (let y = 0; y + dy < h; y++) {
      for (let x = Math.max(0, -dx), end = w - Math.max(0, dx), k = y * w + x, step = dy * w + dx; x < end; x++, k++) {
        const a = grid[k], c = grid[k + step];
        if (a >= 0 && c >= 0 && a !== c) { near[a][c]++; near[c][a]++; }
      }
    }
  }
  const out = new Array(N).fill(-1), used = new Array(PAPER.length).fill(0);
  for (let k = 0; k < N; k++) {
    let best = -1, rank = -1;
    for (let i = 0; i < N; i++) {
      if (out[i] >= 0) continue;
      const taken = new Set(out.filter((c, j) => c >= 0 && near[i][j])).size;
      const r = taken * 1e6 + near[i].reduce((a, c) => a + c, 0);
      if (r > rank) { rank = r; best = i; }
    }
    const cost = PAPER.map((_, c) => out.reduce((a, o, j) => a + (o === c ? near[best][j] : 0), 0) * 100 + used[c]);
    out[best] = cost.indexOf(Math.min(...cost));
    used[out[best]]++;
  }
  return Object.fromEntries(out.map((c, i) => [LETTERS[i], c]));
}
