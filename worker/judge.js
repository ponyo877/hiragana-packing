// Checks layouts and draws them. The free plan gives a Worker 10 ms of CPU and a Durable Object 30 s.
// Unpacking the letters and drawing a card take longer than that, so both happen in here.
import { DurableObject } from "cloudflare:workers";
import { check, decode, encode, loadShapes } from "../site/packing.js";
import { card } from "./card.js";

let shapes; // kept while the object is awake

async function letters(env) {
  const res = await env.ASSETS.fetch("http://localhost/kit/shapes.png"); // any host will do online, but cf dev is strict
  if (!res.ok) throw new Error(`shapes.png: ${res.status}`);
  return loadShapes(await res.arrayBuffer());
}

export class Judge extends DurableObject {
  #letters() {
    shapes ??= letters(this.env).catch(e => { shapes = undefined; throw e; });
    return shapes;
  }

  // {code, missing, repeated, overlaps, score, valid, fill}, or null for a code that cannot be read
  async check(text) {
    let list;
    try { list = decode(text); } catch { return null; }
    return { code: encode(list), ...check(list, await this.#letters()) };
  }

  async draw(code, crown) {
    const list = decode(code), all = await this.#letters();
    return card(list, check(list, all), crown, all);
  }
}
