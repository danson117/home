"use strict";
/**
 * Parent password keyboard: same-gesture focus, numeric inputmode, leading-zero PIN.
 * Karson word-adventure + Alpha humanities. Isolated localhost, headless Edge, iPad viewport.
 * Checks inputmode/type and a 1024x400 fixture only — not a physical iPad, WebKit, or hardware keyboard.
 * Short-viewport layout is hit-tested in place (no manual scroll). Failure details mask synthetic PIN values.
 *
 *   set PLAYWRIGHT_MODULE=C:\Users\Yanson\Documents\Codex\2026-12-23\skydive\work\node_modules\playwright
 *   node tests/parent-keyboard.cjs --out %TEMP%\house44-keyboard
 */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const ROOT = path.resolve(__dirname, "..");
const PW = "0123", WRONG = "123";
const GAMES = [
  { id: "karson", url: "/word-adventure/index.html?from=karson", alpha: false },
  { id: "alpha", url: "/alpha-humanities/index.html", alpha: true },
];
const EDGE = [
  process.env.EDGE_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);
function arg(n, d) { const i = process.argv.indexOf(n); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }
function loadPw() {
  let last;
  for (const m of [process.env.PLAYWRIGHT_MODULE, "playwright"].filter(Boolean)) {
    try { return require(m); } catch (e) { last = e; }
  }
  throw last || new Error("playwright not found");
}
function startServer(root) {
  const rootNorm = path.normalize(root);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      const file = path.normalize(path.join(rootNorm, (rel === "/" ? "/index.html" : rel).replace(/^\/+/, "")));
      if (file !== rootNorm && !file.startsWith(rootNorm + path.sep)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end(); return; }
        const ext = path.extname(file);
        const mime = ext === ".html" ? "text/html; charset=utf-8" : ext === ".js" ? "text/javascript; charset=utf-8" : "application/octet-stream";
        res.writeHead(200, { "Content-Type": mime, "Cache-Control": "no-store" });
        res.end(buf);
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
    server.on("error", reject);
  });
}
function maskVal(v) {
  if (v == null) return v;
  const s = String(v);
  return s ? ("len:" + s.length) : "";
}
function maskFields(fields) {
  const out = {};
  Object.keys(fields || {}).forEach((id) => {
    const f = fields[id];
    out[id] = f ? { type: f.type, inputmode: f.inputmode, value: maskVal(f.value) } : null;
  });
  return out;
}
function maskState(st) {
  if (!st || typeof st !== "object") return st;
  if (st.fields) return { active: st.active, fields: maskFields(st.fields), bag: st.bag || null };
  return maskFields(st);
}
async function tap(page, sel) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: 8000 });
  await loc.tap();
}
async function armGesture(page) {
  await page.evaluate(() => {
    window.__kbGesture = { focusin: [], marks: [] };
    if (window.__kbGestureArmed) return;
    window.__kbGestureArmed = true;
    const bag = () => window.__kbGesture;
    const onFocus = (where, phase) => (ev) => {
      bag().focusin.push({ where, phase, id: ev.target && ev.target.id, active: document.activeElement && document.activeElement.id });
    };
    const onClick = (where, phase) => (ev) => {
      bag().marks.push({
        where, phase, type: ev.type, target: ev.target && ev.target.id,
        active: document.activeElement && document.activeElement.id, focusin: bag().focusin.slice(),
      });
    };
    [["window", window], ["document", document]].forEach(([where, t]) => {
      t.addEventListener("focusin", onFocus(where, "capture"), true);
      t.addEventListener("focusin", onFocus(where, "bubble"), false);
      t.addEventListener("click", onClick(where, "capture"), true);
      t.addEventListener("click", onClick(where, "bubble"), false);
    });
  });
}
function gestureFocused(bag, pwId) {
  const bubbles = (bag.marks || []).filter((m) => m.phase === "bubble" && (m.where === "window" || m.where === "document"));
  return bubbles.some((m) => m.active === pwId && (m.focusin || []).some((f) => f.id === pwId));
}
async function fieldInfo(page, ids) {
  return page.evaluate((want) => {
    const fields = {};
    want.forEach((id) => {
      const el = document.getElementById(id);
      fields[id] = el ? { type: el.getAttribute("type") || el.type, inputmode: el.getAttribute("inputmode") || "", value: el.value } : null;
    });
    return { active: document.activeElement && document.activeElement.id, fields, bag: window.__kbGesture || null };
  }, ids);
}
async function settle(page) { await page.waitForTimeout(80); }
async function formView(page, spec) {
  return page.evaluate((s) => {
    const vw = window.innerWidth, vh = window.innerHeight;
    function shown(el) {
      if (!el || el.hidden) return false;
      if (el.closest && el.closest("[hidden]")) return false;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }
    function hitAt(el, x, y) {
      const hit = document.elementFromPoint(Math.round(x), Math.round(y));
      return !!(hit && (hit === el || el.contains(hit)));
    }
    function box(id) {
      const el = document.getElementById(id);
      if (!shown(el)) return { id, ok: false, reason: "hidden" };
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const radius = Math.max(
        parseFloat(cs.borderTopLeftRadius) || 0,
        parseFloat(cs.borderTopRightRadius) || 0,
        parseFloat(cs.borderBottomLeftRadius) || 0,
        parseFloat(cs.borderBottomRightRadius) || 0
      );
      const insetX = Math.min(Math.max(1, r.width / 2 - 1), Math.max(3, Math.ceil(radius)));
      const insetY = Math.min(Math.max(1, r.height / 2 - 1), Math.max(3, Math.ceil(radius)));
      const inside = r.width >= 40 && r.height >= 40 && r.top >= -1 && r.left >= -1 && r.bottom <= vh + 1 && r.right <= vw + 1;
      const hits = [
        hitAt(el, r.left + r.width / 2, r.top + r.height / 2),
        hitAt(el, r.left + insetX, r.top + insetY),
        hitAt(el, r.right - insetX, r.top + insetY),
        hitAt(el, r.left + insetX, r.bottom - insetY),
        hitAt(el, r.right - insetX, r.bottom - insetY),
      ];
      return {
        id, ok: inside && hits.every(Boolean), inside, hits,
        r: { t: Math.round(r.top), l: Math.round(r.left), b: Math.round(r.bottom), ri: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) },
      };
    }
    const backs = ["reset37Cancel", "parentFood41Back", "parentEnergyBack"].filter((id) => shown(document.getElementById(id)));
    const items = (s.ids || []).map(box);
    const active = document.activeElement && document.activeElement.id;
    return {
      vw, vh, backs, oneBack: backs.length === 1 && backs[0] === s.backId,
      cancelShown: shown(document.getElementById("reset37Cancel")),
      items, together: items.length > 0 && items.every((x) => x.ok),
      active, focusedPw: active === s.pwId,
    };
  }, spec);
}
async function runGame(page, origin, game, fails) {
  const tag = game.id;
  const check = (id, ok, detail) => { if (!ok) fails.push(tag + "-" + id + (detail ? " :: " + JSON.stringify(detail) : "")); };
  const foodSpec = { ids: ["parentFood41Pw", "parentFood41Go", "parentFood41Back"], pwId: "parentFood41Pw", backId: "parentFood41Back" };
  const energySpec = { ids: ["parentEnergyPw", "parentEnergyGo", "parentEnergyBack"], pwId: "parentEnergyPw", backId: "parentEnergyBack" };
  await page.goto(origin + game.url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction((needAlpha) => window.Trip && window.Care && (!needAlpha || window.AlphaCloze), game.alpha, { timeout: 12000 });
  await tap(page, "#careBtn");
  await page.waitForSelector("#careModal .careTop #careParentBtn", { timeout: 8000 });
  await tap(page, "#careModal .careTop #careParentBtn");
  await page.waitForSelector("#reset37Food", { state: "visible", timeout: 8000 });
  await armGesture(page);
  await tap(page, "#reset37Food");
  await page.waitForSelector("#parentFood41", { state: "visible", timeout: 8000 });
  await settle(page);
  let st = await fieldInfo(page, ["parentFood41Pw", "parentFood41Pw2"]);
  check("food-setup-gesture", gestureFocused(st.bag, "parentFood41Pw") && st.active === "parentFood41Pw", maskState(st));
  check("food-setup-fields", ["parentFood41Pw", "parentFood41Pw2"].every((id) => st.fields[id] && st.fields[id].type === "password" && st.fields[id].inputmode === "numeric"), maskFields(st.fields));
  let view = await formView(page, foodSpec);
  check("food-setup-one-back", view.oneBack && !view.cancelShown, view);
  await page.setViewportSize({ width: 1024, height: 400 });
  await settle(page);
  view = await formView(page, foodSpec);
  check("food-setup-short-resize", view.vw === 1024 && view.vh === 400 && view.together && view.focusedPw && view.oneBack && !view.cancelShown, view);
  await page.locator("#parentFood41Pw").fill(PW);
  await tap(page, "#parentFood41Pw2");
  await page.locator("#parentFood41Pw2").fill(PW);
  st = await fieldInfo(page, ["parentFood41Pw", "parentFood41Pw2"]);
  check("leading-zero-kept-setup", st.fields.parentFood41Pw.value === PW && st.fields.parentFood41Pw2.value === PW, maskFields(st.fields));
  await armGesture(page);
  await tap(page, "#parentFood41Go");
  st = await fieldInfo(page, ["parentFood41Pw"]);
  check("food-setup-submit-focus", gestureFocused(st.bag, "parentFood41Pw") && st.active === "parentFood41Pw", maskState(st));
  await page.waitForFunction(() => window.Care && !window.Care.needsParentSetup() && document.getElementById("parentFood41Go") && !document.getElementById("parentFood41Go").disabled, null, { timeout: 8000 });
  await settle(page);
  view = await formView(page, foodSpec);
  check("food-login-short-after-setup", view.together && view.focusedPw && view.oneBack && !view.cancelShown, view);
  await page.locator("#parentFood41Qty").fill("1");
  await page.locator("#parentFood41Pw").fill(WRONG);
  await tap(page, "#parentFood41Go");
  await page.waitForFunction(() => document.getElementById("parentFood41Go") && !document.getElementById("parentFood41Go").disabled, null, { timeout: 8000 });
  const foodWrong = await page.evaluate(() => (window.Care.info && window.Care.info().food) | 0);
  check("wrong-without-leading-zero", foodWrong === 0, { foodWrong });
  await page.locator("#parentFood41Pw").fill(PW);
  st = await fieldInfo(page, ["parentFood41Pw"]);
  check("leading-zero-kept-login", st.fields.parentFood41Pw.value === PW, maskFields(st.fields));
  await tap(page, "#parentFood41Go");
  await page.waitForFunction(() => window.Care.info && (window.Care.info().food | 0) === 1, null, { timeout: 8000 });
  await tap(page, "#parentFood41Kb");
  st = await fieldInfo(page, ["parentFood41Pw"]);
  check("food-letter-kb", st.fields.parentFood41Pw.inputmode === "text", maskFields(st.fields));
  await tap(page, "#parentFood41Kb");
  st = await fieldInfo(page, ["parentFood41Pw"]);
  check("food-numeric-again", st.fields.parentFood41Pw.inputmode === "numeric", maskFields(st.fields));
  await tap(page, "#parentFood41Back");
  await page.waitForSelector("#reset37Energy", { state: "visible", timeout: 8000 });
  await armGesture(page);
  await tap(page, "#reset37Energy");
  await page.waitForSelector("#parentEnergyPanel", { state: "visible", timeout: 8000 });
  await settle(page);
  st = await fieldInfo(page, ["parentEnergyPw"]);
  check("energy-gesture", gestureFocused(st.bag, "parentEnergyPw") && st.active === "parentEnergyPw", maskState(st));
  check("energy-fields", st.fields.parentEnergyPw && st.fields.parentEnergyPw.type === "password" && st.fields.parentEnergyPw.inputmode === "numeric", maskFields(st.fields));
  view = await formView(page, energySpec);
  check("energy-short-open", view.vw === 1024 && view.vh === 400 && view.together && view.focusedPw && view.oneBack && !view.cancelShown, view);
  await tap(page, "#parentEnergyKb");
  st = await fieldInfo(page, ["parentEnergyPw"]);
  check("energy-letter-kb", st.fields.parentEnergyPw.inputmode === "text", maskFields(st.fields));
  await tap(page, "#parentEnergyKb");
  st = await fieldInfo(page, ["parentEnergyPw"]);
  check("energy-numeric-again", st.fields.parentEnergyPw.inputmode === "numeric", maskFields(st.fields));
  await settle(page);
  view = await formView(page, energySpec);
  check("energy-btns-short-vp", view.together && view.focusedPw && view.oneBack && !view.cancelShown, view);
  await tap(page, "#parentEnergyBack");
  await tap(page, "#reset37Food");
  await page.waitForSelector("#parentFood41Go", { state: "visible", timeout: 8000 });
  await settle(page);
  view = await formView(page, foodSpec);
  check("food-btns-short-vp", view.together && view.focusedPw && view.oneBack && !view.cancelShown, view);
}
async function main() {
  const out = path.resolve(arg("--out", path.join(process.env.TEMP || os.tmpdir(), "house44-keyboard")));
  const workspace = path.resolve(arg("--workspace", ROOT));
  fs.mkdirSync(out, { recursive: true });
  const exe = EDGE.find((p) => p && fs.existsSync(p));
  if (!exe) throw new Error("Edge not found");
  const { chromium } = loadPw();
  const { server, port } = await startServer(workspace);
  const origin = "http://127.0.0.1:" + port;
  const fails = [];
  try {
    for (const game of GAMES) {
      const profile = path.join(out, "profile-" + game.id);
      fs.mkdirSync(profile, { recursive: true });
      const context = await chromium.launchPersistentContext(profile, {
        executablePath: exe, viewport: { width: 1024, height: 768 }, screen: { width: 1024, height: 768 },
        userAgent: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
        deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "zh-HK", headless: true, timeout: 20000,
        args: ["--disable-extensions", "--no-first-run", "--disable-sync"],
      });
      await context.route("**/*", (route) => {
        const u = route.request().url();
        return u.indexOf("http://127.0.0.1") === 0 || u.indexOf("data:") === 0 || u.indexOf("blob:") === 0 ? route.continue() : route.abort();
      });
      const page = context.pages()[0] || (await context.newPage());
      page.setDefaultTimeout(8000);
      try { await runGame(page, origin, game, fails); }
      catch (e) { fails.push(game.id + "-exception :: " + String(e && e.message ? e.message : e)); }
      await context.close().catch(() => {});
    }
  } finally { server.close(); }
  const summary = { pass: fails.length === 0, fails, out, origin, note: "Headless Edge iPad viewport fixture only. Not a physical keyboard or WebKit device test." };
  fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.pass ? 0 : 1);
}
main().catch((e) => { console.error(String(e && e.stack ? e.stack : e)); process.exit(2); });
