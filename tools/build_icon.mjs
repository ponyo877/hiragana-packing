// Builds site/favicon.svg: あ and ん, packed by the rules into the smallest square for the two that keeps them nearly upright.
// usage: node tools/build_icon.mjs
import { readFileSync, writeFileSync } from "node:fs";
import * as P from "../site/packing.js";
import { MAT, PAPER, runs } from "../site/picture.js";

const root = new URL("..", import.meta.url);
const shapes = await P.loadShapes(Uint8Array.from(readFileSync(new URL("site/kit/shapes.png", root))).buffer);
const list = [
  { ch: "あ", x: 26, y: 0, deg: 348 },
  { ch: "ん", x: 0, y: 25, deg: 3 },
];
if (P.overlap(...list, shapes)) throw new Error("The letters overlap");

const { w, h } = P.bounds(list, shapes), side = Math.max(w, h), edge = 6, box = side + 2 * edge;
const path = p => {
  let d = "";
  runs(shapes(p.ch, p.deg), (y, from, to) => { d += `M${p.x + from + edge} ${p.y + y + edge}h${to - from}v1h${from - to}z`; });
  return d;
};
writeFileSync(new URL("site/favicon.svg", root), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}" shape-rendering="crispEdges"><rect width="${box}" height="${box}" rx="13" fill="${MAT}" shape-rendering="auto"/>${
  list.map((p, i) => `<path fill="${PAPER[i + 1]}" d="${path(p)}"/>`).join("")}</svg>\n`);
console.log(`${side} px`);
