// GET  /api/layouts/<code>       verdict and score as JSON
// GET  /api/layouts/<code>.png   picture card; with ?crown, a layout that set a record wears one
// GET  /api/ranking              {ranking, history}
// POST /api/entries              {code, name, post?} enters the ranking
// GET  /<code>                   the page, with a link preview of that layout
// Everything else is a static file from site/. Problems come as {error: id}; the page has the words for each id.
export { Judge } from "./judge.js";
export { Ranking } from "./ranking.js";

const CODE = /^HP1[A-Za-z0-9_-]{230}$/;
const LOOK = 1; // of the picture cards. A new number drops the ones in the cache
const ranking = ctx => ctx.exports.Ranking.getByName("main");
const judge = (ctx, name = "main") => ctx.exports.Judge.getByName(name);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), path = url.pathname;
    if (request.headers.get("x-forwarded-proto") === "http") { // browsers hide what the page needs to check the letters
      url.protocol = "https:";
      return Response.redirect(url.href, 301);
    }
    try {
      if (path.startsWith("/api/")) return await api(request, env, ctx, url);
      if (path === "/" || path.startsWith("/HP1")) return await page(env, ctx, url);
      return await env.ASSETS.fetch(request);
    } catch (e) {
      console.error(e);
      return json({ error: "server" }, 500);
    }
  },
};

const json = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { "access-control-allow-origin": "*", ...headers } });

async function api(request, env, ctx, url) {
  const layout = url.pathname.match(/^\/api\/layouts\/(HP1[A-Za-z0-9_-]{230})(\.png)?$/);
  if (layout && request.method === "GET") {
    const verdict = await judge(ctx).check(layout[1]);
    if (!verdict) return json({ error: "code" }, 400);
    if (!layout[2]) return json(verdict);
    const { code } = verdict, asked = url.searchParams.has("crown");
    const cache = caches.default, key = new Request(`${url.origin}/api/layouts/${code}.png?${LOOK}${asked ? "crown" : ""}`);
    let res = await cache.match(key);
    if (!res) {
      const crown = asked && await ranking(ctx).wasRecord(code), keep = asked === crown; // it may still become a record
      res = new Response(await judge(ctx, code).draw(code, crown), {
        headers: { "content-type": "image/png", "cache-control": keep ? "public, max-age=604800" : "no-store" },
      });
      if (keep) ctx.waitUntil(cache.put(key, res.clone()));
    }
    return res;
  }
  if (url.pathname === "/api/ranking" && request.method === "GET") return json(await ranking(ctx).list(), 200, { "cache-control": "no-store" });
  if (url.pathname === "/api/entries" && request.method === "POST") return await enter(request, env, ctx);
  return json({ error: "endpoint" }, 404);
}

async function enter(request, env, ctx) {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (env.LIMIT && !(await env.LIMIT.limit({ key: ip })).success) return json({ error: "busy" }, 429);
  const text = await request.text();
  let body;
  try {
    body = text.length < 2000 && JSON.parse(text);
  } catch { /* handled below */ }
  if (!body || typeof body.code !== "string" || typeof body.name !== "string") return json({ error: "json" }, 400);

  const verdict = CODE.test(body.code) && await judge(ctx).check(body.code);
  if (!verdict) return json({ error: "code" }, 400);
  if (!verdict.valid) return json({ error: "rules", ...verdict }, 400);

  const name = body.name.normalize("NFKC").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  if (!name || [...name].length > 24) return json({ error: "name" }, 400);

  let post = null;
  if (body.post) {
    const m = String(body.post).trim().match(/^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status\/(\d{1,20})(?:[/?#].*)?$/);
    if (!m) return json({ error: "post" }, 400);
    post = `https://x.com/${m[1]}/status/${m[2]}`;
  }

  const entries = ranking(ctx), { code, score } = verdict;
  if (!(await entries.add({ code, score, name, post }))) return json({ error: "taken" }, 409);
  const now = await entries.list();
  const rank = now.ranking.findIndex(r => r.code === code) + 1;
  return json({ rank: rank || null, score, ...now }, 201);
}

// The page itself, with a preview of the layout in the link (or of the current record).
async function page(env, ctx, url) {
  const html = await env.ASSETS.fetch(new URL("/", url));
  let code = url.pathname.slice(1), title = "ひらがなパッキング", text = "ひらがな46字を いちばん小さい正方形に";
  const result = CODE.test(code) ? await judge(ctx).check(code) : null;
  if (result) {
    title = result.valid ? `ひらがな46字を ${result.score}×${result.score} px に` : "ひらがなパッキング 作りかけの配置";
    if (result.valid) text = `充填率 ${result.fill.toFixed(2)}%`;
  }
  const best = await ranking(ctx).best().catch(() => null);
  if (!result) code = best;
  const set = (selector, value) => [selector, { element: e => { e.setAttribute("content", value); } }];
  const rewrite = new HTMLRewriter();
  for (const [selector, handler] of [
    set('meta[property="og:title"]', title),
    set('meta[property="og:description"]', text),
    set('meta[property="og:url"]', url.origin + url.pathname),
    set('meta[property="og:image"]', code ? `${url.origin}/api/layouts/${code}.png${code === best ? "?crown" : ""}` : `${url.origin}/og.png`),
  ]) rewrite.on(selector, handler);
  return rewrite.transform(new Response(html.body, html));
}
