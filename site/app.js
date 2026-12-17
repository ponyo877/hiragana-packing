import * as P from "./packing.js";
import { CLASH, MAT, PAPER, colorize } from "./picture.js";

const MARGIN = 14; // px of mat around the square
const INK = "#14213d", FONT = 'Noto, "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';

const $ = id => document.getElementById(id);
const canvas = $("board");
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)");

let shapes;
let api = false, ranking = [], past = [];   // filled by the server; without one, the page still checks layouts
let layout = [], colors = {}, result = null, code = null;
let view = { x: 0, y: 0, size: 200 };
let picked = null, drag = null, undo = [], playing = 0;

// ---- words ----

const WORDS = {
  code: "配置コードが壊れています コードは HP1 と230字です",
  header: "読めませんでした CSVの1行目は id,x,y,deg です",
  row: "字 x y deg の4つが必要です",
  whole: "数は整数で書いてください",
  far: "字が遠すぎます",
  wide: "字が離れすぎていて描けません",
  shapes: "字形を読み込めませんでした ページを読み込み直してください",
  forged: "字形が公式のものと違うので判定できません",
  name: "名前は1〜24文字にしてください",
  post: "ポストのリンクは https://x.com/name/status/123 の形です",
  taken: "同じ配置がもう順位表にあります",
  rules: "規則に合わない配置です",
  busy: "回数が多すぎます 1分待ってください",
  server: "サーバーでエラーが起きました もう一度試してください",
};
const words = (id, detail) => (WORDS[id] ?? WORDS.server) + (detail ? `（${detail}）` : "");

// ---- drawing ----

const size = score => `${score} px`;

function frame(list, margin = MARGIN) {
  const b = P.bounds(list, shapes), L = Math.max(b.w, b.h);
  return { x: b.x0 - margin, y: b.y0 - margin, size: L + 2 * margin };
}

// The outline of a letter along its pixels, around (0, 0).
const outlines = new WeakMap();
function outline(m) {
  let path = outlines.get(m);
  if (path) return path;
  path = new Path2D();
  const on = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && m.ink[y * m.w + x];
  const next = new Map(), key = (x, y) => y * (m.w + 1) + x; // corner -> ways to leave it, with the ink on the right
  const add = (x, y, dx, dy) => { const k = key(x, y); next.has(k) ? next.get(k).push([dx, dy]) : next.set(k, [[dx, dy]]); };
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (on(x, y)) {
    if (!on(x, y - 1)) add(x, y, 1, 0);
    if (!on(x + 1, y)) add(x + 1, y, 0, 1);
    if (!on(x, y + 1)) add(x + 1, y + 1, -1, 0);
    if (!on(x - 1, y)) add(x, y + 1, 0, -1);
  }
  for (const [k, ways] of next) while (ways.length) {
    let x = k % (m.w + 1), y = Math.floor(k / (m.w + 1)), last = null;
    path.moveTo(x, y);
    for (let out = ways; out?.length; out = next.get(key(x, y))) {
      const [dx, dy] = out.pop();
      if (last && (last[0] !== dx || last[1] !== dy)) path.lineTo(x, y);
      last = [dx, dy]; x += dx; y += dy;
    }
    path.closePath();
  }
  outlines.set(m, path);
  return path;
}

function draw(g, px, list, v, { square = true, picked: on = null, clash = [] } = {}) {
  const s = px / v.size, at = k => Math.round(k * s), thin = Math.max(1, Math.round(px / 900));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = MAT;
  g.fillRect(0, 0, px, px);
  const b = P.bounds(list, shapes), L = Math.max(b.w, b.h), ox = b.x0 - v.x, oy = b.y0 - v.y;

  if (square) {
    // a line every 10 px, stronger every 50
    for (let k = -Math.ceil(Math.max(ox, oy) / 10); k * 10 < v.size; k++) {
      g.fillStyle = k % 5 ? "rgba(255,255,255,.10)" : "rgba(255,255,255,.26)";
      g.fillRect(at(ox + k * 10), 0, thin, px);
      g.fillRect(0, at(oy + k * 10), px, thin);
    }
  }

  const put = p => g.setTransform(s, 0, 0, s, (p.x - v.x) * s, (p.y - v.y) * s);
  for (const p of list) {
    put(p);
    g.fillStyle = PAPER[colors[p.ch] ?? 0];
    g.fill(outline(shapes(p.ch, p.deg)));
  }
  g.setTransform(s, 0, 0, s, -v.x * s, -v.y * s);
  g.fillStyle = CLASH;
  for (const [one, two] of clash) {
    const p = list.find(q => q.ch === one), q = list.find(q => q.ch === two);
    const m = shapes(p.ch, p.deg), n = shapes(q.ch, q.deg);
    for (let y = Math.max(p.y, q.y); y < Math.min(p.y + m.h, q.y + n.h); y++) {
      for (let x = Math.max(p.x, q.x); x < Math.min(p.x + m.w, q.x + n.w); x++) {
        if (m.ink[(y - p.y) * m.w + x - p.x] && n.ink[(y - q.y) * n.w + x - q.x]) g.fillRect(x - .25, y - .25, 1.5, 1.5);
      }
    }
  }
  const top = list.find(p => p.ch === on);
  if (top) {
    put(top);
    g.strokeStyle = INK;
    g.lineWidth = thin * 3 / s;
    g.lineJoin = "round";
    g.stroke(outline(shapes(top.ch, top.deg)));
  }
  g.setTransform(1, 0, 0, 1, 0, 0);

  if (square) {
    const w = thin * 2;
    g.strokeStyle = "#fff";
    g.lineWidth = w;
    g.strokeRect(at(ox) - w / 2, at(oy) - w / 2, at(ox + L) - at(ox) + w, at(oy + L) - at(oy) + w);
    g.fillStyle = "#fff";
    g.font = `700 ${Math.round(MARGIN * .5 * s)}px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(size(L), at(ox + L / 2), at(oy + L + MARGIN / 2));
  }
}

function paint() {
  const px = Math.round(canvas.clientWidth * devicePixelRatio);
  if (!px || !layout.length) return;
  if (canvas.width !== px) canvas.width = canvas.height = px;
  draw(ctx, px, layout, view, { picked, clash: result.overlaps });
}

// ---- state ----

function set(next, { keepView = false, remember = true, fresh = false, animate = false } = {}) {
  if (remember && layout.length) undo.push(layout);
  layout = next;
  result = P.check(layout, shapes);
  code = result.missing.length || result.repeated.length ? null : P.encode(layout);
  if (fresh) { colors = colorize(layout, shapes); picked = null; }
  if (!keepView) view = frame(layout);
  if (code) {
    $("code").value = code;
    clearTimeout(set.address); // browsers limit how often the address may change
    set.address = setTimeout(() => { if (code) history.replaceState(null, "", url()); }, 250);
  }
  $("problem").textContent = "";
  report();
  if (animate && !still.matches) assemble(); else paint();
}

function report() {
  const { score, missing, repeated, overlaps, valid, fill } = result;
  $("score").textContent = score;
  $("score").parentElement.classList.toggle("off", !valid);
  const best = ranking[0], mine = ranking.find(r => r.code === code);
  const gap = best ? score - best.score : 0;
  $("standing").textContent = !valid ? "まだ規則に合っていません" : `充填率 ${fill.toFixed(2)}%　` + (
    mine ? (mine === best ? `1位 ${mine.name}` : `${ranking.indexOf(mine) + 1}位 ${mine.name}`)
      : !api ? "" : !best || gap < 0 ? "新記録" : gap ? `1位まで ${size(gap)}` : "1位と同じ大きさ");

  const rule = (id, ok, why) => {
    $(id).className = ok ? "ok" : "no";
    $(id).querySelector("span").textContent = ok ? "" : why;
  };
  rule("r-set", !missing.length && !repeated.length,
    [missing.length && `足りない字 ${missing.join(" ")}`, repeated.length && `2回使った字 ${repeated.join(" ")}`].filter(Boolean).join("　"));
  rule("r-move", true);
  rule("r-overlap", !overlaps.length,
    overlaps.slice(0, 8).map(([p, q]) => `${p}と${q}`).join("　") + (overlaps.length > 8 ? `　ほか${overlaps.length - 8}組` : ""));

  const ready = valid && code;
  for (const id of ["post", "link", "image"]) $(id).disabled = !ready;
  $("csv").disabled = !layout.length;
  $("said").textContent = valid && !code ? "1023 px以内に集めるとリンクにできます" : "";
  $("undo").disabled = !undo.length;
  $("enter").hidden = !api;
  $("post").classList.toggle("main", !api);
  $("enter").disabled = !ready || !!mine;
  const p = layout.find(q => q.ch === picked);
  $("picked").hidden = !p;
  if (p) $("pickedName").textContent = `${p.ch}  ${p.deg}°`;
}

// The letters start in rows and fly into place.
function assemble() {
  const start = rowsLayout(), from = new Map(start.map(p => [p.ch, p]));
  const a = P.bounds(start, shapes), b = P.bounds(layout, shapes), L = Math.max(b.w, b.h);
  const id = ++playing, t0 = performance.now(), k = L / a.w;
  const step = now => {
    if (id !== playing) return;
    const t = Math.min(1, (now - t0) / 1100);
    if (t === 1) return paint();
    const list = layout.map((p, i) => {
      const u = Math.min(1, Math.max(0, t * 1.5 - i * .5 / layout.length)), e = 1 - (1 - u) ** 3;
      const q = from.get(p.ch), m = shapes(p.ch, 0), n = shapes(p.ch, p.deg);
      const deg = (Math.round(((p.deg + 180) % 360 - 180) * e) + 360) % 360, r = shapes(p.ch, deg);
      const sx = b.x0 + (q.x + m.w / 2 - a.x0) * k, sy = b.y0 + (q.y + m.h / 2 - a.y0) * k;
      return { ch: p.ch, deg, x: sx + (p.x + n.w / 2 - sx) * e - r.w / 2, y: sy + (p.y + n.h / 2 - sy) * e - r.h / 2 };
    });
    const px = canvas.width = canvas.height = Math.round(canvas.clientWidth * devicePixelRatio);
    draw(ctx, px, list, view, { square: false });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Seven letters to a row, each in the middle of its place.
function rowsLayout() {
  return [...P.LETTERS].map((ch, i) => {
    const m = shapes(ch, 0);
    return { ch, deg: 0, x: i % 7 * 64 + Math.floor((64 - m.w) / 2), y: Math.floor(i / 7) * 64 + Math.floor((64 - m.h) / 2) };
  });
}

function load(text) {
  try {
    const next = P.parse(text);
    if (!next.length) throw new P.LayoutError("header");
    const b = P.bounds(next, shapes);
    if (Math.max(b.w, b.h) > 3000) throw new P.LayoutError("wide");
    set(next, { fresh: true, animate: true });
    return true;
  } catch (e) {
    if (!(e instanceof P.LayoutError)) throw e;
    $("problem").textContent = words(e.id, e.detail);
    if (layout.length) {
      $("standing").textContent = "絵は前の配置のままです";
      $("score").parentElement.classList.add("off");
      for (const id of ["post", "enter", "link", "image", "csv"]) $(id).disabled = true;
    }
    return false;
  }
}

// ---- moving letters by hand ----

const place = (ch, change) => layout.map(p => (p.ch === ch ? { ...p, ...change(p) } : p));

function turn(ch, by, remember = true) {
  set(place(ch, p => {
    // turn about the middle of the letter, and remember it so that rounding does not add up
    const deg = (p.deg + by + 360) % 360, from = shapes(ch, p.deg), to = shapes(ch, deg);
    const c = turn.center?.ch === ch && turn.center.x === p.x && turn.center.y === p.y ? turn.center
      : { cx: p.x + from.w / 2, cy: p.y + from.h / 2 };
    const x = Math.round(c.cx - to.w / 2), y = Math.round(c.cy - to.h / 2);
    turn.center = { ch, x, y, cx: c.cx, cy: c.cy };
    return { deg, x, y };
  }), { keepView: true, remember });
}

// Holding a turn button, or Q or E, turns the letter one step and then slowly keeps turning it.
let spin = null;
function startTurn(ch, way) {
  stopTurn();
  if (!ch) return;
  const me = spin = {};
  turn(ch, way);
  me.wait = setTimeout(() => {
    let last = performance.now(), owed = 0;
    requestAnimationFrame(function step(now) {
      if (spin !== me || picked !== ch) return;
      owed += Math.min(100, Math.max(0, now - last)) * .02; // 20 degrees per second
      last = now;
      const by = Math.floor(owed);
      owed -= by;
      if (by) turn(ch, way * by, false); // the whole hold is one step for Undo
      requestAnimationFrame(step);
    });
  }, 300);
}
function stopTurn() {
  clearTimeout(spin?.wait);
  spin = null;
}

// Is the letter clear of all others after moving by (x, y)?
function clear(ch, x, y) {
  const p = layout.find(q => q.ch === ch), moved = { ...p, x: p.x + x, y: p.y + y };
  return layout.every(q => q.ch === ch || !P.overlap(moved, q, shapes));
}

// A letter dropped on others slides out, the shortest way, until it just touches them.
const WAYS = [];
for (let x = -16; x <= 16; x++) for (let y = -16; y <= 16; y++) if (x * x + y * y <= 256) WAYS.push([x, y]);
WAYS.sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d);
function settle(ch) {
  const [x, y] = WAYS.find(([x, y]) => clear(ch, x, y)) ?? [0, 0];
  set(place(ch, p => ({ x: p.x + x, y: p.y + y })), { remember: false });
}

// The arrow keys push a letter until it touches another one.
function push(ch, x, y, far) {
  let k = far;
  if (clear(ch, 0, 0)) for (k = 0; k < far && clear(ch, x * (k + 1), y * (k + 1)); k++);
  else k = 1;
  if (k === far && far > 1) return; // nothing in the way
  if (k) set(place(ch, p => ({ x: p.x + x * k, y: p.y + y * k })), { keepView: true });
}

function spotAt(e) {
  const r = canvas.getBoundingClientRect(), s = view.size / r.width;
  return [(e.clientX - r.left) * s, (e.clientY - r.top) * s];
}

function letterAt(e) {
  if (!layout.length) return null;
  const [x, y] = spotAt(e), px = Math.floor(view.x + x), py = Math.floor(view.y + y), all = [...layout].reverse(); // the last one drawn is on top
  const reach = (e.pointerType === "touch" ? 14 : 5) * view.size / canvas.clientWidth; // close counts
  for (const [dx, dy] of WAYS) {
    if (dx * dx + dy * dy > reach * reach) break;
    const on = all.find(p => {
      const m = shapes(p.ch, p.deg), i = px + dx - p.x, j = py + dy - p.y;
      return i >= 0 && j >= 0 && i < m.w && j < m.h && m.ink[j * m.w + i];
    });
    if (on) return on.ch;
  }
  return null;
}

canvas.addEventListener("pointerdown", e => {
  if (e.button) return;
  playing++;
  const ch = letterAt(e), armed = e.pointerType !== "touch" || ch === picked;
  picked = ch;
  if (ch && armed) {
    const p = layout.find(q => q.ch === ch);
    drag = { ch, at: spotAt(e), x: p.x, y: p.y, before: layout, moved: false };
    canvas.setPointerCapture(e.pointerId);
  }
  report();
  paint();
});
canvas.addEventListener("pointermove", e => {
  if (!drag) {
    canvas.style.cursor = letterAt(e) ? "grab" : "default";
    return;
  }
  canvas.style.cursor = "grabbing";
  const [x, y] = spotAt(e), nx = drag.x + Math.round(x - drag.at[0]), ny = drag.y + Math.round(y - drag.at[1]);
  const p = layout.find(q => q.ch === drag.ch);
  if (p.x === nx && p.y === ny) return;
  drag.moved = true;
  set(place(drag.ch, () => ({ x: nx, y: ny })), { keepView: true, remember: false });
});
function drop() {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.moved) { undo.push(d.before); settle(d.ch); }
}
canvas.addEventListener("pointerup", drop);
canvas.addEventListener("pointercancel", drop);
// On touch, the first tap picks a letter. Only a picked letter can be dragged, so the page still scrolls.
canvas.addEventListener("touchmove", e => { if (drag) e.preventDefault(); }, { passive: false });
canvas.addEventListener("touchstart", e => { if (drag) e.preventDefault(); }, { passive: false });
let rolled = 0;
canvas.addEventListener("wheel", e => {
  const ch = letterAt(e);
  if (!ch || ch !== picked || e.ctrlKey) return;
  e.preventDefault();
  rolled += e.deltaMode ? e.deltaY * 30 : e.deltaY; // trackpads send many small steps
  const steps = Math.trunc(rolled / 30);
  if (!steps) return;
  rolled -= steps * 30;
  turn(ch, -Math.sign(steps) * Math.min(5, Math.abs(steps)));
}, { passive: false });
canvas.addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (k === "escape") { picked = null; report(); paint(); return; }
  if (/^[a-z]$/.test(k) && (e.altKey || e.ctrlKey || e.metaKey)) return;
  if (!picked) return;
  const way = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (way) push(picked, ...way, e.shiftKey ? 512 : 1);
  else if (k === "q" || k === "e") { if (!e.repeat) startTurn(picked, k === "q" ? 1 : -1); }
  else return;
  e.preventDefault();
});
canvas.addEventListener("keyup", e => { if (/^[qe]$/i.test(e.key)) stopTurn(); });
canvas.addEventListener("blur", stopTurn);
addEventListener("keydown", e => {
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) {
    e.preventDefault();
    back();
  }
});
function back() {
  if (undo.length) set(undo.pop(), { remember: false });
}
for (const [id, way] of [["ccw", 1], ["cw", -1]]) {
  $(id).onpointerdown = e => { if (!e.button) startTurn(picked, way); };
  $(id).onclick = e => { if (!e.detail) turn(picked, way); }; // from the keyboard
  $(id).oncontextmenu = e => e.preventDefault();              // a long press on a phone
}
for (const end of ["pointerup", "pointercancel", "blur"]) addEventListener(end, stopTurn);
$("undo").onclick = back;
$("rows").onclick = () => set(rowsLayout(), { fresh: true });

// ---- sharing ----

// With the server, every layout has its own page, so links show its picture. Without one, the code goes after a #.
const url = () => new URL(api ? "/" + code : "#" + code, api ? location.origin : location.href).href;
const say = text => { $("said").textContent = text; };

function save(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function picture() {
  const c = document.createElement("canvas"), v = frame(layout), s = Math.max(2, Math.round(1300 / v.size)), px = c.width = c.height = s * v.size;
  const g = c.getContext("2d");
  draw(g, px, layout, v);
  const y = px - MARGIN / 2 * s;
  g.fillStyle = "#fff";
  g.font = `700 ${Math.round(MARGIN * .5 * s)}px ${FONT}`;
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillText("#ひらがなパッキング", MARGIN * s, y);
  g.textAlign = "right";
  g.fillText(`充填率 ${result.fill.toFixed(2)}%`, px - MARGIN * s, y);
  return new Promise(done => c.toBlob(done, "image/png"));
}

function post() {
  const best = ranking[0], record = api && (!best || result.score < best.score || best.code === code);
  return `${record ? "新記録 " : ""}ひらがな46字を ${result.score}×${result.score} px に詰めました（充填率 ${result.fill.toFixed(2)}%）\n#ひらがなパッキング`;
}

$("post").onclick = () => {
  window.open("https://x.com/intent/post?" + new URLSearchParams({ text: post(), url: url() }), "_blank", "noopener");
};
$("link").onclick = async () => {
  await navigator.clipboard.writeText(url());
  say("リンクをコピーしました");
};
$("csv").onclick = () => save(new Blob([P.toCSV(layout)], { type: "text/csv" }), `hiragana-packing-${result.score}.csv`);
$("image").onclick = async () => {
  const blob = await picture(), name = `hiragana-packing-${result.score}.png`;
  const file = new File([blob], name, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], text: `${post()}\n${url()}` }).catch(() => {});
    return;
  }
  save(blob, name);
};

$("code").addEventListener("input", () => {
  const text = $("code").value;
  if (text.trim()) return load(text);
  $("problem").textContent = "";
  report();
});
$("code").addEventListener("focus", () => $("code").select());
$("open").onclick = () => $("file").click();
$("file").onchange = async () => {
  const [file] = $("file").files;
  if (file) load(await file.text());
  $("file").value = "";
};
addEventListener("dragover", e => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); });
addEventListener("drop", async e => {
  const [file] = e.dataTransfer?.files ?? [];
  if (!file) return;
  e.preventDefault();
  load(await file.text());
});
addEventListener("hashchange", () => { if (location.hash.length > 1) load(location.hash); });
new ResizeObserver(paint).observe(canvas);

$("help").onclick = () => $("about").showModal();
$("aboutClose").onclick = () => $("about").close();
$("about").onclick = e => { if (e.target === $("about")) $("about").close(); };

// ---- start ----

async function letters() {
  const res = await fetch("kit/shapes.png").catch(() => null);
  if (!res?.ok) throw new P.LayoutError("shapes");
  const data = await res.arrayBuffer();
  const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map(b => b.toString(16).padStart(2, "0")).join("");
  if (sum !== P.SHAPES_SHA256) throw new P.LayoutError("forged");
  return P.loadShapes(data);
}

function lasting(ms) {
  const hours = ms / 36e5;
  return hours < 1 ? `${Math.max(1, Math.floor(hours * 60))}分` : hours < 48 ? `${Math.floor(hours)}時間` : `${Math.floor(hours / 24)}日`;
}

function show(data) {
  ranking = data.ranking;
  past = data.history;
  const open = r => {
    const button = document.createElement("button"), c = document.createElement("canvas");
    const list = P.decode(r.code), keep = colors;
    c.width = c.height = 224;
    colors = colorize(list, shapes);
    draw(c.getContext("2d"), 224, list, frame(list, 3), { square: false });
    colors = keep;
    button.append(c, size(r.score));
    button.onclick = () => { load(r.code); scrollTo({ top: 0, behavior: still.matches ? "auto" : "smooth" }); };
    return button;
  };
  const row = (...cells) => {
    const tr = document.createElement("tr");
    for (const [content, name] of cells) {
      const td = document.createElement("td");
      td.append(content);
      if (name) td.className = name;
      tr.append(td);
    }
    return tr;
  };
  const day = r => {
    const when = new Date(r.created_at).toLocaleDateString("ja-JP");
    return r.post ? Object.assign(document.createElement("a"), { href: r.post, textContent: when, target: "_blank", rel: "noopener nofollow ugc" }) : when;
  };
  $("ranking").replaceChildren(...ranking.map((r, i) => row([String(i + 1)], [open(r)], [r.name],
    [`${P.check(P.decode(r.code), shapes).fill.toFixed(2)}%`, "wide"], [String(r.entries), "wide"], [day(r)])));
  $("past").replaceChildren(...past.map(r => row([open(r)], [r.name], [lasting((r.until ?? Date.now()) - r.created_at) + (r.until ? "" : "〜")])));
  $("nobody").hidden = ranking.length > 0;
  $("rankingTable").hidden = !ranking.length;
  $("pastBox").hidden = past.length < 2;
  $("rankingBox").hidden = false;
}

// ---- entering the ranking ----

$("enter").onclick = () => {
  $("entryScore").textContent = size(result.score);
  $("entryProblem").textContent = "";
  try { $("name").value ||= localStorage.getItem("name") ?? ""; } catch { /* storage may be off */ }
  $("entry").showModal();
};
$("cancel").onclick = () => $("entry").close();
$("entryForm").onsubmit = async e => {
  e.preventDefault();
  $("send").disabled = true;
  $("entryProblem").textContent = "";
  try {
    const name = $("name").value;
    const res = await fetch("/api/entries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, name, post: $("postLink").value || undefined }),
    });
    const body = await res.json();
    if (!res.ok) throw new P.LayoutError(body.error);
    try { localStorage.setItem("name", name); } catch { /* storage may be off */ }
    $("entry").close();
    show(body);
    report();
    say(body.rank ? `提出しました ${body.rank}位です` : "提出しました 順位表には一番良い配置が残ります");
  } catch (err) {
    $("entryProblem").textContent = words(err.id);
  } finally {
    $("send").disabled = false;
  }
};

try {
  const [m, board] = await Promise.all([
    letters(),
    fetch("/api/ranking").then(r => (r.ok ? r.json() : null)).catch(() => null),
    document.fonts.load("700 16px Noto", "充填率0").catch(() => {}),
  ]);
  shapes = m;
  if (board) { api = true; show(board); }
  const asked = location.pathname.slice(1).startsWith("HP1") ? location.pathname : location.hash.length > 1 ? location.hash : "";
  if (!asked || !load(asked)) {
    const problem = $("problem").textContent;
    if (ranking.length) load(ranking[0].code); else set(rowsLayout(), { fresh: true });
    if (problem) $("problem").textContent = problem;
  }
} catch (e) {
  $("standing").textContent = words(e.id ?? "shapes");
  throw e;
}
