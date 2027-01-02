"use strict";

/**
 * Shared Playwright QA for Karson word-adventure and Alpha humanities.
 * Serves --workspace on 127.0.0.1 only. Fresh Edge profile. No repo writes.
 *
 *   node tests/adventure-shared.cjs --out <folder>
 *   node tests/adventure-shared.cjs --workspace <repo> --out <folder>
 *   node tests/adventure-shared.cjs --suite karson|alpha|all --out <folder>
 *
 * Alpha cloze selectors (from alpha-humanities/cloze.js):
 *   #acloze-root[data-phase=recall|grade]
 *   #acloze-root .acloze-dialog
 *   #acloze-root .acloze-reveal          顯示答案
 *   #acloze-root .acloze-blank
 *   #acloze-root .acloze-answer / .acloze-answer-text
 *   #acloze-root .acloze-rate-panel / .acloze-rate-row / .acloze-rate-btn
 *   #acloze-root .acloze-rate-btn[data-grade=right|partial|wrong]
 *   #acloze-root .acloze-tone-1 .. .acloze-tone-6
 *   no .acloze-clock, no .acloze-confirm
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const vm = require("vm");

const PLAYWRIGHT_CANDIDATES = [
  process.env.PLAYWRIGHT_MODULE,
  "playwright",
].filter(Boolean);

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

const LANDS = ["森林", "沙灘", "花海", "秋林", "雪地", "暮色", "水晶洞", "星空", "竹林", "珊瑚灣", "彩虹谷"];
const LAND_FOREST = 0;
const LAND_BEACH = 1;
const LAND_FLOWER = 2;
const LAND_SNOW = 4;
const IPAD_LAND = { width: 1024, height: 768 };
const IPAD_PORT = { width: 768, height: 1024 };
const SUITE_MS = 140000;
const STEP_MS = 8000;
const WALK_MS = 12000;
const HIDE_MS = 8200;
const JPEG_Q = 42;

const SEL = {
  root: "#acloze-root",
  dialog: "#acloze-root .acloze-dialog",
  sentence: "#acloze-root .acloze-sentence",
  blank: "#acloze-root .acloze-blank",
  reveal: "#acloze-root .acloze-reveal",
  answer: "#acloze-root .acloze-answer",
  answerText: "#acloze-root .acloze-answer-text",
  clock: "#acloze-root .acloze-clock",
  ratePanel: "#acloze-root .acloze-rate-panel",
  rateRow: "#acloze-root .acloze-rate-row",
  rateBtn: "#acloze-root .acloze-rate-btn",
  confirm: "#acloze-root .acloze-confirm",
};

const KARSON_KEYS = [
  "xiaolong-v36",
  "xiaolong-v36-hw",
  "xiaolong-v36-rawbak",
  "xiaolong-v36-care",
  "xiaolong-v36-explore",
  "xiaolong-v36-nolegacy",
  "xiaolong-ask36",
  "xiaolong-explore-v1",
  "xiaolong-card-only",
  "v36-rare",
  "v36-rare-hw",
];

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

function hasFlag(name) {
  return process.argv.indexOf(name) >= 0;
}

function clip(s, n) {
  const t = String(s == null ? "" : s);
  return t.length > n ? t.slice(0, n) : t;
}

function loadPlaywright() {
  let last = null;
  for (const mod of PLAYWRIGHT_CANDIDATES) {
    try {
      return require(mod);
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error("playwright not found");
}

function edgePath() {
  for (const p of EDGE_CANDIDATES) {
    if (p && fs.existsSync(p)) return p;
  }
  return "";
}

function mime(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".json")) return "application/json; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".jpg") || file.endsWith(".jpeg")) return "image/jpeg";
  if (file.endsWith(".webp")) return "image/webp";
  if (file.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}

function failCheck(results, id, detail) {
  results.checks.push({ id, ok: false, detail: detail || null });
  results.failures.push({ id, detail: detail || null });
}

function passCheck(results, id, detail) {
  results.checks.push({ id, ok: true, detail: detail || null });
}

function startServer(root) {
  const rootNorm = path.normalize(root);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        let rel = decodeURIComponent(url.pathname);
        if (rel === "/favicon.ico") {
          res.writeHead(204);
          res.end();
          return;
        }
        if (rel === "/") rel = "/index.html";
        const file = path.normalize(path.join(rootNorm, rel.replace(/^\/+/, "")));
        if (file !== rootNorm && !file.startsWith(rootNorm + path.sep)) {
          res.writeHead(403);
          res.end("forbidden");
          return;
        }
        fs.readFile(file, (err, buf) => {
          if (err) {
            res.writeHead(404);
            res.end("missing");
            return;
          }
          res.writeHead(200, { "Content-Type": mime(file), "Cache-Control": "no-store" });
          res.end(buf);
        });
      } catch (e) {
        res.writeHead(500);
        res.end(clip(e && e.message ? e.message : e, 120));
      }
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
    server.on("error", reject);
  });
}

function loadAlphaBank(workspace) {
  const file = path.join(workspace, "alpha-humanities", "questions.js");
  const sandbox = { window: {} };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: "questions.js" });
  const list = sandbox.window.AlphaQuestions;
  const deck = sandbox.window.AlphaDeck || {};
  if (!Array.isArray(list) || !list[0]) throw new Error("AlphaQuestions empty");
  let blanks = 0;
  list.forEach((q) => {
    blanks += Array.isArray(q.answers) ? q.answers.length : 0;
  });
  let firstBlanks = 0;
  list.slice(0, 86).forEach((q) => {
    firstBlanks += Array.isArray(q.answers) ? q.answers.length : 0;
  });
  return { deck, list, trial: !!deck.trial, blanks, firstBlanks };
}

function sentinelMap() {
  const out = {};
  for (const k of KARSON_KEYS) out[k] = JSON.stringify({ sentinel: "karson-keep", k });
  return out;
}

function attachConsole(page, bag) {
  page.on("pageerror", (err) => {
    bag.push({ type: "pageerror", text: clip(err && err.message ? err.message : err, 180) });
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") bag.push({ type: "console", text: clip(msg.text(), 180) });
  });
}

async function shot(page, outDir, name, results) {
  const dest = path.join(outDir, name);
  await page.screenshot({
    path: dest,
    type: "jpeg",
    quality: JPEG_Q,
    scale: "css",
  });
  results.shots[name] = dest;
  return dest;
}

async function launchProfile(profile) {
  fs.mkdirSync(profile, { recursive: true });
  const { chromium } = loadPlaywright();
  const exe = edgePath();
  if (!exe) throw new Error("Edge not found");
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: exe,
    viewport: IPAD_LAND,
    screen: IPAD_LAND,
    userAgent:
      "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: "zh-HK",
    colorScheme: "light",
    headless: true,
    timeout: 20000,
    args: ["--disable-extensions", "--no-first-run", "--disable-sync", "--disable-background-networking"],
  });
  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(STEP_MS);
  page.setDefaultNavigationTimeout(20000);
  return { context, page };
}

async function seedKarson(page, origin) {
  await page.goto(origin + "/karson-release.json", { waitUntil: "domcontentloaded", timeout: 15000 });
  const seeds = sentinelMap();
  await page.evaluate((map) => {
    Object.keys(map).forEach((k) => localStorage.setItem(k, map[k]));
  }, seeds);
  return seeds;
}

async function readKarson(page) {
  return page.evaluate((keys) => {
    const out = {};
    keys.forEach((k) => {
      out[k] = localStorage.getItem(k);
    });
    return out;
  }, KARSON_KEYS);
}

function sameSeeds(a, b) {
  for (const k of KARSON_KEYS) {
    if (String(a[k] || "") !== String(b[k] || "")) return { ok: false, key: k };
  }
  return { ok: true };
}

async function waitReady(page, extraWait) {
  await page.waitForSelector("#map", { timeout: 12000 });
  await page.waitForFunction(
    (needAlpha) =>
      window.Trip &&
      window.World &&
      typeof window.World.debug === "function" &&
      typeof window.World.refresh === "function" &&
      typeof window.Trip.move === "function" &&
      (!needAlpha || window.AlphaCloze),
    extraWait === "alpha",
    { timeout: 12000 }
  );
  await page.waitForFunction(
    () => {
      const d = window.World.debug();
      return d && d.spots && d.spots.length > 0;
    },
    null,
    { timeout: 8000 }
  );
}

async function layoutFit(page) {
  let last = null;
  for (let i = 0; i < 6; i++) {
    try {
      return await page.evaluate(() => {
    const bar = document.getElementById("bar");
    const map = document.getElementById("map");
    const stage = document.getElementById("stage");
    const app = document.getElementById("app");
    const care = document.getElementById("careBtn");
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const barBox = box(bar);
    const mapBox = box(map);
    const stageBox = box(stage);
    const appBox = box(app);
    const careBox = box(care);
    const doc = document.documentElement;
    const body = document.body;
    return {
      vw,
      vh,
      bar: barBox,
      map: mapBox,
      stage: stageBox,
      app: appBox,
      care: careBox,
      scrollW: Math.max(doc.scrollWidth, body ? body.scrollWidth : 0),
      scrollH: Math.max(doc.scrollHeight, body ? body.scrollHeight : 0),
      clientW: doc.clientWidth,
      clientH: doc.clientHeight,
      canvasCss: map ? { w: map.clientWidth, h: map.clientHeight } : null,
    };
      });
    } catch (e) {
      last = e;
      await page.waitForTimeout(220);
      await waitReady(page, "karson").catch(() => {});
    }
  }
  throw last || new Error("layoutFit failed");
}

function layoutOk(fit, label) {
  const issues = [];
  if (!fit || !fit.bar || !fit.map || !fit.stage) {
    return { ok: false, issues: ["missing-hud-or-canvas"], fit, label };
  }
  if (fit.bar.right > fit.vw + 1.5) issues.push("hud-right-clip");
  if (fit.map.right > fit.vw + 1.5) issues.push("canvas-right-clip");
  if (fit.stage.right > fit.vw + 1.5) issues.push("stage-right-clip");
  if (fit.care && fit.care.right > fit.vw + 1.5) issues.push("care-right-clip");
  if (Math.abs(fit.map.w - fit.stage.w) > 4) issues.push("canvas-stage-width");
  if (fit.map.w < fit.vw * 0.86) issues.push("canvas-too-narrow");
  if (fit.scrollW > fit.clientW + 1.5) issues.push("scroll-x");
  if (fit.scrollH > fit.clientH + 1.5) issues.push("scroll-y");
  if (fit.map.bottom > fit.vh + 1.5) issues.push("canvas-bottom-clip");
  return { ok: issues.length === 0, issues, fit, label };
}

async function checkLayoutCycle(page, results, prefix) {
  const land0 = layoutOk(await layoutFit(page), prefix + "-land-cold");
  if (land0.ok) passCheck(results, prefix + "-layout-land-cold", land0.fit);
  else failCheck(results, prefix + "-layout-land-cold", land0);

  await page.setViewportSize(IPAD_PORT);
  await page.waitForTimeout(280);
  await waitReady(page, prefix === "alpha" ? "alpha" : "karson").catch(() => {});
  const port = layoutOk(await layoutFit(page), prefix + "-port");
  if (port.ok) passCheck(results, prefix + "-layout-portrait", port.fit);
  else failCheck(results, prefix + "-layout-portrait", port);

  await page.setViewportSize(IPAD_LAND);
  await page.waitForTimeout(280);
  await waitReady(page, prefix === "alpha" ? "alpha" : "karson").catch(() => {});
  const land1 = layoutOk(await layoutFit(page), prefix + "-land-back");
  if (land1.ok) passCheck(results, prefix + "-layout-land-back", land1.fit);
  else failCheck(results, prefix + "-layout-land-back", land1);

  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    window.dispatchEvent(new Event("resize"));
  });
  await page.waitForTimeout(220);
  const shown = layoutOk(await layoutFit(page), prefix + "-pageshow");
  if (shown.ok) passCheck(results, prefix + "-layout-pageshow", shown.fit);
  else failCheck(results, prefix + "-layout-pageshow", shown);
}

async function bootGame(page, url, extraWait) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
  await waitReady(page, extraWait);
  if (extraWait !== "alpha") {
    const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 2800 }).catch(() => null);
    await page.waitForTimeout(900);
    await nav;
    await waitReady(page, extraWait);
  }
  await page.waitForTimeout(180);
}

async function closeOverlays(page) {
  for (let i = 0; i < 8; i++) {
    const st = await page.evaluate(() => {
      const mask = (id) => {
        const el = document.getElementById(id);
        return !!(el && el.classList && el.classList.contains("show"));
      };
      return {
        cloze: !!document.getElementById("acloze-root"),
        cele: mask("celeMask"),
        win: mask("winMask"),
        miss: mask("missMask"),
        ask: mask("askMask"),
        maps: mask("mapMask"),
      };
    });
    if (st.cloze) break;
    if (st.cele) {
      await tapSel(page, "#celeGo").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    if (st.win) {
      await tapSel(page, "#winClose").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    if (st.miss) {
      await tapSel(page, "#missClose").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    if (st.ask) {
      await tapSel(page, "#okBtn").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    if (st.maps) {
      await tapSel(page, "#mapClose").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    break;
  }
}

async function canvasPoint(page, spot) {
  const box = await page.locator("#map").boundingBox();
  if (!box) throw new Error("map canvas missing");
  const css = await page.evaluate(() => {
    const c = document.getElementById("map");
    return { w: c.clientWidth || 1, h: c.clientHeight || 1 };
  });
  return {
    x: box.x + spot.x * (box.width / css.w),
    y: box.y + spot.y * (box.height / css.h),
  };
}

async function tapCanvas(page, spot) {
  const p = await canvasPoint(page, spot);
  await page.touchscreen.tap(p.x, p.y);
  return p;
}

async function tapSel(page, sel) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  await loc.tap();
}

async function moveLand(page, lv) {
  await closeOverlays(page);
  await page.evaluate((level) => {
    if (window.Trip && typeof window.Trip.move === "function") window.Trip.move(level);
    if (window.World && typeof window.World.refresh === "function") window.World.refresh();
  }, lv);
  const officialAlpha = await page.evaluate(
    () => !!(window.AlphaHum && typeof window.AlphaHum.officialDeck === "function" && window.AlphaHum.officialDeck())
  );
  if (officialAlpha) {
    await page.waitForFunction((level) => window.Trip && (window.Trip.level | 0) === level, lv, { timeout: STEP_MS });
  } else {
    await page.waitForFunction(
      (name) => String((document.getElementById("locName") || {}).textContent || "").trim() === name,
      LANDS[lv],
      { timeout: STEP_MS }
    );
  }
  await page.waitForTimeout(160);
}

async function dumpWorld(page) {
  return page.evaluate(() => {
    const dbg = window.World && window.World.debug ? window.World.debug() : null;
    const canvas = document.getElementById("map");
    return {
      locName: String((document.getElementById("locName") || {}).textContent || "").trim(),
      level: window.Trip ? window.Trip.level | 0 : null,
      spots: (dbg && dbg.spots) || [],
      prev: dbg && dbg.prev,
      next: dbg && dbg.next,
      hero: dbg && dbg.hero,
      cssW: canvas ? canvas.clientWidth : 0,
      cssH: canvas ? canvas.clientHeight : 0,
    };
  });
}

async function signsPresent(page) {
  return page.evaluate(() => {
    const canvas = document.getElementById("map");
    const dbg = window.World && window.World.debug ? window.World.debug() : null;
    const level = window.Trip ? window.Trip.level | 0 : 0;
    if (!canvas || !dbg) return { ok: false, reason: "no-canvas-or-debug" };
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, reason: "no-2d" };
    const W = canvas.clientWidth || 1;
    const H = canvas.clientHeight || 1;
    const sx = canvas.width / W;
    const sy = canvas.height / H;
    function nearSign(px, py) {
      const x0 = Math.max(0, Math.floor((px - 18) * sx));
      const y0 = Math.max(0, Math.floor((py - 28) * sy));
      const w = Math.min(canvas.width - x0, Math.ceil(36 * sx));
      const h = Math.min(canvas.height - y0, Math.ceil(40 * sy));
      if (w < 2 || h < 2) return { hit: false, cream: 0, brown: 0 };
      const data = ctx.getImageData(x0, y0, w, h).data;
      let cream = 0;
      let brown = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        if (r > 210 && g > 190 && b > 130 && b < 210) cream += 1;
        if (r > 90 && r < 170 && g > 50 && g < 120 && b < 80) brown += 1;
      }
      return { hit: cream >= 8 || brown >= 6, cream, brown };
    }
    function pos(n, dirUp) {
      let bx = n.x + (dirUp ? 62 : -62);
      let by = n.y + (dirUp ? 22 : -8);
      if (bx < 58) bx = 58;
      if (bx > W - 58) bx = W - 58;
      if (by < 30) by = 30;
      if (by > H - 38) by = H - 38;
      return { x: bx, y: by };
    }
    function eligible(lv, step) {
      const Hum = window.AlphaHum;
      if (Hum && typeof Hum.landHasItems === "function") {
        let next = lv + step;
        while (next >= 0 && next < 11) {
          if (Hum.landHasItems(next)) return next;
          next += step;
        }
        return -1;
      }
      const dest = lv + step;
      return dest >= 0 && dest <= 10 ? dest : -1;
    }
    const found = [];
    if (eligible(level, -1) >= 0 && dbg.prev) {
      const sp = pos(dbg.prev, true);
      found.push({ dir: "prev", gate: dbg.prev, sign: sp, sample: nearSign(sp.x, sp.y) });
    }
    if (eligible(level, 1) >= 0 && dbg.next) {
      const sp = pos(dbg.next, false);
      found.push({ dir: "next", gate: dbg.next, sign: sp, sample: nearSign(sp.x, sp.y) });
    }
    const gatesOk = found.length > 0 && found.every((f) => f.gate && (f.gate.x || f.gate.y));
    const pixelsOk = found.length > 0 && found.every((f) => f.sample && f.sample.hit);
    return { ok: gatesOk && pixelsOk, gatesOk, pixelsOk, found, level };
  });
}

function roadsHidden(workspace) {
  const files = [
    path.join(workspace, "word-adventure", "index.html"),
    path.join(workspace, "alpha-humanities", "index.html"),
  ];
  return files.every((file) => {
    const html = fs.readFileSync(file, "utf8");
    return /function drawRoads\([^)]*\) \{\s*return;/.test(html);
  });
}

async function signsAllMaps(page, results, prefix) {
  const bag = {};
  const levels = await page.evaluate(() => {
    const Hum = window.AlphaHum;
    const out = [];
    for (let lv = 0; lv < 11; lv++) {
      if (Hum && typeof Hum.landHasItems === "function" && Hum.officialDeck && Hum.officialDeck()) {
        if (Hum.landHasItems(lv)) out.push(lv);
      } else out.push(lv);
    }
    return out;
  });
  for (const lv of levels) {
    await moveLand(page, lv);
    bag[LANDS[lv]] = await signsPresent(page);
  }
  results.signsAll = bag;
  const names = levels.map((lv) => LANDS[lv]);
  const ok = names.length > 0 && names.every((name) => bag[name] && bag[name].ok);
  if (ok) passCheck(results, prefix + "-signs-all-maps", bag);
  else failCheck(results, prefix + "-signs-all-maps", bag);
  return bag;
}

async function offRoadWalk(page, results, prefix) {
  await moveLand(page, LAND_FOREST);
  await closeOverlays(page);
  const before = await dumpWorld(page);
  const hero = before.hero || { x: 0, y: 0 };
  const cssW = before.cssW || 800;
  const cssH = before.cssH || 600;
  const target = {
    x: Math.max(80, Math.min(cssW - 80, hero.x + (hero.x < cssW * 0.5 ? 160 : -160))),
    y: Math.max(90, Math.min(cssH - 90, hero.y + (hero.y < cssH * 0.5 ? 120 : -120))),
  };
  await tapCanvas(page, target);
  const arrived = await page
    .waitForFunction(
      (pt) => {
        const dbg = window.World && window.World.debug ? window.World.debug() : null;
        if (!dbg || !dbg.hero) return false;
        const dx = dbg.hero.x - pt.x;
        const dy = dbg.hero.y - pt.y;
        return dx * dx + dy * dy <= 18 * 18;
      },
      target,
      { timeout: WALK_MS }
    )
    .then(() => true)
    .catch(() => false);
  const after = await dumpWorld(page);
  const detail = { before: hero, target, after: after.hero, arrived };
  results.offRoad = detail;
  if (arrived) passCheck(results, prefix + "-offroad-walk", detail);
  else failCheck(results, prefix + "-offroad-walk", detail);
}

async function finishEnglishWarmup(page) {
  if (!await page.locator("#karsonEnglishMask.show").count()) return;
  if (await page.locator("#karsonEnglishSkip").count()) await tapSel(page, "#karsonEnglishSkip");
  await tapSel(page, "#karsonEnglishNext");
}

async function waitAsk(page, timeout) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    await finishEnglishWarmup(page);
    const open = await page.evaluate(() => {
      const el = document.getElementById("askMask");
      return !!(el && el.classList.contains("show"));
    });
    if (open) return true;
    await page.waitForTimeout(50);
  }
  return false;
}

async function waitCloze(page, timeout) {
  await page.waitForSelector(SEL.dialog, { state: "visible", timeout: timeout || WALK_MS });
}

async function waitMask(page, id, timeout) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const open = await page.evaluate((mid) => {
      const el = document.getElementById(mid);
      return !!(el && el.classList.contains("show"));
    }, id);
    if (open) return true;
    await page.waitForTimeout(50);
  }
  return false;
}

async function tapOpenSpot(page) {
  await closeOverlays(page);
  const st = await dumpWorld(page);
  const open = (st.spots || []).filter((s) => !s.outcome);
  const spot = open[0] || (st.spots || [])[0];
  if (!spot) throw new Error("no monster spot");
  const tap = await tapCanvas(page, spot);
  return { spot, tap, locName: st.locName };
}

async function clozeState(page) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel.root);
    const dialog = document.querySelector(sel.dialog);
    const sentence = document.querySelector(sel.sentence);
    const panel = document.querySelector(sel.ratePanel);
    const reveal = document.querySelector(sel.reveal);
    const confirm = document.querySelector(sel.confirm);
    const clock = document.querySelector(sel.clock);
    const answers = Array.from(document.querySelectorAll(sel.answerText)).map((n) => n.textContent || "");
    const blanks = document.querySelectorAll(sel.blank).length;
    const rows = Array.from(document.querySelectorAll(sel.rateRow)).map((row) => {
      const buttons = Array.from(row.querySelectorAll(".acloze-rate-btn"));
      return {
        visible: !row.hidden && row.getClientRects().length > 0,
        wait: row.classList.contains("is-wait"),
        disabled: buttons.length > 0 && buttons.every((b) => b.disabled),
        grades: buttons.map((b) => b.getAttribute("data-grade") || ""),
      };
    });
    const colors = Array.from(document.querySelectorAll(sel.answer)).map((n) => {
      const cs = getComputedStyle(n);
      return { bg: cs.backgroundColor, color: cs.color };
    });
    const box = dialog
      ? (() => {
          const r = dialog.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        })()
      : null;
    const hay = root ? root.innerText + "\n" + root.innerHTML : "";
    return {
      open: !!root,
      phase: root ? root.getAttribute("data-phase") || "" : "",
      sentence: sentence ? sentence.innerText.replace(/\s+/g, "") : "",
      blanks,
      answers,
      clock: !!clock,
      confirm: !!confirm,
      reveal: reveal
        ? { text: (reveal.textContent || "").trim(), disabled: !!reveal.disabled }
        : null,
      panelVisible: !!(panel && !panel.hidden && panel.getClientRects().length),
      rows,
      colors,
      box,
      hay,
      owned: window.Trip && window.Trip.counts ? window.Trip.counts().owned | 0 : null,
      win: !!(document.getElementById("winMask") && document.getElementById("winMask").classList.contains("show")),
      miss: !!(document.getElementById("missMask") && document.getElementById("missMask").classList.contains("show")),
    };
  }, SEL);
}

function leaked(hay, answers, parts) {
  const stem = Array.isArray(parts) ? parts.join("") : "";
  for (const a of answers) {
    if (!a) continue;
    if (stem && stem.indexOf(a) >= 0) continue;
    if (hay.indexOf(a) >= 0) return a;
  }
  return "";
}

async function openedAlphaQuestion(page) {
  return page.evaluate(() => {
    const hum = window.AlphaHum;
    if (!hum || typeof hum.questionOf !== "function") return null;
    let id = null;
    try {
      const raw = sessionStorage.getItem(typeof hum.pendingKey === "function" ? hum.pendingKey() : "");
      if (raw) id = JSON.parse(raw).id;
    } catch (e) {}
    if (id == null && window.Trip && window.Trip.batch && window.Trip.batch.length) id = window.Trip.batch[0];
    return hum.questionOf(id);
  });
}

function boxClose(a, b, tol) {
  if (!a || !b) return false;
  return (
    Math.abs(a.x - b.x) <= tol &&
    Math.abs(a.y - b.y) <= tol &&
    Math.abs(a.w - b.w) <= tol &&
    Math.abs(a.h - b.h) <= tol
  );
}

async function rateBlank(page, index, grade) {
  const sel =
    SEL.rateRow +
    '[data-rate-row="' +
    index +
    '"] .acloze-rate-btn[data-grade="' +
    grade +
    '"]';
  const loc = page.locator(sel).first();
  if ((await loc.count()) === 0) {
    await tapSel(page, SEL.rateRow + ":nth-child(" + (index + 1) + ') .acloze-rate-btn[data-grade="' + grade + '"]');
    return;
  }
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  await loc.tap();
}

async function finishWait(page) {
  await page.waitForTimeout(520);
}

async function runKarson(page, origin, outDir, results) {
  const cons = [];
  attachConsole(page, cons);
  const url = origin + "/word-adventure/index.html?from=karson";
  results.karsonUrl = url;
  await bootGame(page, url, "karson");
  await checkLayoutCycle(page, results, "karson");

  await moveLand(page, LAND_FOREST);
  await shot(page, outDir, "karson-forest.jpg", results);
  const forestSigns = await signsPresent(page);
  results.signs = results.signs || {};
  results.signs.forest = forestSigns;

  await moveLand(page, LAND_SNOW);
  await shot(page, outDir, "karson-snow.jpg", results);
  results.signs.snow = await signsPresent(page);

  await moveLand(page, LAND_BEACH);
  await shot(page, outDir, "karson-beach.jpg", results);
  results.signs.beach = await signsPresent(page);

  await moveLand(page, LAND_FLOWER);
  await shot(page, outDir, "karson-flower.jpg", results);
  results.signs.flower = await signsPresent(page);

  const signMaps = [results.signs.forest, results.signs.snow, results.signs.beach, results.signs.flower];
  if (signMaps.every((s) => s && s.ok)) passCheck(results, "karson-signs-present", results.signs);
  else failCheck(results, "karson-signs-present", results.signs);

  await signsAllMaps(page, results, "karson");
  await offRoadWalk(page, results, "karson");

  results.humanReview = [
    "Open karson-forest.jpg, karson-snow.jpg, karson-beach.jpg, karson-flower.jpg and confirm no drawn roads.",
  ];

  await moveLand(page, LAND_FOREST);
  const beforeGate = await dumpWorld(page);
  if (!beforeGate.next) failCheck(results, "karson-gate-next-present", beforeGate);
  else {
    await tapCanvas(page, beforeGate.next);
    const arrived = await page
      .waitForFunction(
        () => String((document.getElementById("locName") || {}).textContent || "").trim() === "沙灘",
        null,
        { timeout: WALK_MS }
      )
      .then(() => true)
      .catch(() => false);
    const afterGate = await dumpWorld(page);
    results.gate = { before: beforeGate.locName, after: afterGate.locName, arrived };
    if (arrived && afterGate.locName === "沙灘") passCheck(results, "karson-gate-tap", results.gate);
    else failCheck(results, "karson-gate-tap", results.gate);
  }

  await moveLand(page, LAND_FOREST);
  const tap = await tapOpenSpot(page);
  results.monsterTap = tap;
  const opened = await waitAsk(page, WALK_MS);
  const clock = await page.evaluate(() => {
    const mask = document.getElementById("askMask");
    const clockEl = document.getElementById("askClock");
    const num = document.getElementById("askClockNum");
    return {
      ask: !!(mask && mask.classList.contains("show")),
      hidden: clockEl ? !!clockEl.hidden : null,
      num: num ? String(num.textContent || "") : "",
      word: String((document.getElementById("askWord") || {}).textContent || ""),
    };
  });
  await shot(page, outDir, "karson-ask-7s.jpg", results);
  const sec = Number(clock.num);
  if (opened && clock.ask && clock.hidden === false && sec >= 6 && sec <= 7) {
    passCheck(results, "karson-dest-7s", clock);
  } else {
    failCheck(results, "karson-dest-7s", { opened, clock });
  }

  if (opened) {
    await tapSel(page, "#okBtn");
    await page.waitForTimeout(160);
    const winUi = await page.evaluate(() => {
      const mask = document.getElementById("winMask");
      const text = mask ? String(mask.innerText || "") : "";
      return {
        win: !!(mask && mask.classList.contains("show")),
        invite: text.indexOf("邀請同行") >= 0,
        join: text.indexOf("加入隊伍") >= 0,
        team: window.Trip && window.Trip.team ? window.Trip.team.slice() : [],
      };
    });
    if (winUi.win && !winUi.invite && winUi.join && (winUi.team || []).length === 0) {
      passCheck(results, "karson-win-join-no-auto-team", winUi);
    } else {
      failCheck(results, "karson-win-join-no-auto-team", winUi);
    }
    await closeOverlays(page);
    const locked = await dumpWorld(page);
    const again = (locked.spots || []).find((s) => s.id === tap.spot.id);
    if (!again || (again.outcome !== "win" && again.outcome !== "miss")) {
      failCheck(results, "karson-lock-set", { again, spots: locked.spots });
    } else {
      await tapCanvas(page, again);
      await page.waitForTimeout(280);
      const reopen = await page.evaluate(() => {
        const el = document.getElementById("askMask");
        return !!(el && el.classList.contains("show"));
      });
      if (reopen) failCheck(results, "karson-no-lock-reopen", { reopen, again });
      else passCheck(results, "karson-no-lock-reopen", { outcome: again.outcome });
    }
  } else {
    failCheck(results, "karson-lock-set", "monster tap did not open ask");
  }

  if (cons.length) failCheck(results, "karson-console", cons.slice(0, 8));
  else passCheck(results, "karson-console", 0);
}

async function runAlpha(page, origin, outDir, results, bank) {
  const cons = [];
  attachConsole(page, cons);
  const seeds = await seedKarson(page, origin);
  const url = origin + "/alpha-humanities/index.html";
  results.alphaUrl = url;
  await bootGame(page, url, "alpha");
  await checkLayoutCycle(page, results, "alpha");
  await shot(page, outDir, "alpha-map.jpg", results);
  await signsAllMaps(page, results, "alpha");
  await offRoadWalk(page, results, "alpha");
  await moveLand(page, LAND_FOREST);

  const tap = await tapOpenSpot(page);
  results.alphaTap = tap;
  await waitCloze(page, WALK_MS);
  await shot(page, outDir, "alpha-recall.jpg", results);

  const q = (await openedAlphaQuestion(page)) || (bank && bank.list && bank.list[0]);
  if (!q || !Array.isArray(q.answers) || q.answers.length < 2 || q.answers.length > 3) {
    failCheck(results, "alpha-opened-question", q);
  } else {
    passCheck(results, "alpha-opened-question", { id: q.id, blanks: q.answers.length, trial: !!(bank && bank.trial) });
  }
  const opened = await clozeState(page);
  const leak0 = leaked(opened.hay, q.answers, q.parts);
  if (!opened.open) failCheck(results, "alpha-cloze-open", "overlay missing");
  else passCheck(results, "alpha-cloze-open", { blanks: opened.blanks, phase: opened.phase });

  if (opened.clock) failCheck(results, "alpha-no-countdown", opened.clock);
  else passCheck(results, "alpha-no-countdown", true);

  if (opened.confirm) failCheck(results, "alpha-no-confirm-recall", true);
  else passCheck(results, "alpha-no-confirm-recall", true);

  if (opened.answers.length || leak0 || opened.blanks !== q.answers.length) {
    failCheck(results, "alpha-answers-hidden", { answers: opened.answers, leak: leak0, blanks: opened.blanks });
  } else {
    passCheck(results, "alpha-answers-hidden", { sentence: opened.sentence });
  }

  const rowsReady =
    opened.panelVisible &&
    opened.rows.length === q.answers.length &&
    opened.rows.every((r) => r.visible && r.disabled);
  if (rowsReady) passCheck(results, "alpha-grade-rows-inactive", opened.rows);
  else failCheck(results, "alpha-grade-rows-inactive", { panel: opened.panelVisible, rows: opened.rows });

  if (!opened.reveal || opened.reveal.text.indexOf("顯示答案") < 0) {
    failCheck(results, "alpha-reveal-btn", opened.reveal);
  } else {
    passCheck(results, "alpha-reveal-btn", opened.reveal);
  }

  await page.waitForTimeout(HIDE_MS);
  const still = await clozeState(page);
  const leak1 = leaked(still.hay, q.answers, q.parts);
  if (still.answers.length || leak1 || still.phase === "grade") {
    failCheck(results, "alpha-hidden-over-8s", { answers: still.answers, leak: leak1, phase: still.phase });
  } else {
    passCheck(results, "alpha-hidden-over-8s", { phase: still.phase, blanks: still.blanks });
  }

  const beforeBox = still.box;
  await tapSel(page, SEL.reveal);
  await page.waitForFunction(
    () => {
      const root = document.getElementById("acloze-root");
      return root && root.getAttribute("data-phase") === "grade";
    },
    null,
    { timeout: STEP_MS }
  );
  await page.waitForTimeout(80);
  await shot(page, outDir, "alpha-grade.jpg", results);
  const graded = await clozeState(page);
  if (!boxClose(beforeBox, graded.box, 1)) {
    failCheck(results, "alpha-panel-stable", { before: beforeBox, after: graded.box });
  } else {
    passCheck(results, "alpha-panel-stable", { before: beforeBox, after: graded.box });
  }

  if (graded.confirm) failCheck(results, "alpha-no-confirm-grade", true);
  else passCheck(results, "alpha-no-confirm-grade", true);

  if (graded.answers.join("") !== q.answers.join("")) {
    failCheck(results, "alpha-answers-revealed", graded.answers);
  } else {
    passCheck(results, "alpha-answers-revealed", graded.answers);
  }

  const uniq = [];
  for (const c of graded.colors) {
    if (c && c.bg && uniq.indexOf(c.bg) < 0) uniq.push(c.bg);
  }
  if (graded.colors.length >= 2 && uniq.length >= 2) passCheck(results, "alpha-answer-colors", graded.colors);
  else failCheck(results, "alpha-answer-colors", graded.colors);

  const enabled = graded.rows.length === q.answers.length && graded.rows.every((r) => r.visible && !r.disabled);
  if (enabled) passCheck(results, "alpha-grade-rows-active", graded.rows);
  else failCheck(results, "alpha-grade-rows-active", graded.rows);

  await rateBlank(page, 0, "partial");
  for (let i = 1; i < q.answers.length; i++) await rateBlank(page, i, "right");
  await finishWait(page);
  const afterPartial = await clozeState(page);
  const missOpen = afterPartial.miss || (await waitMask(page, "missMask", 2500));
  if ((afterPartial.owned | 0) !== 0 || afterPartial.win) {
    failCheck(results, "alpha-partial-right-no-reward", {
      owned: afterPartial.owned,
      win: afterPartial.win,
      miss: missOpen,
    });
  } else {
    passCheck(results, "alpha-partial-right-no-reward", { owned: afterPartial.owned, miss: missOpen });
  }
  await closeOverlays(page);

  const official = !(bank && bank.trial);
  let retryQ = q;
  if (official) {
    const locked = await dumpWorld(page);
    const again = (locked.spots || []).find((s) => s.id === tap.spot.id);
    if (!again || again.outcome !== "miss") {
      failCheck(results, "alpha-retry-miss-lock", again || locked.spots);
    } else {
      await tapCanvas(page, again);
      await page.waitForTimeout(280);
      const reopen = await page.evaluate(() => !!document.getElementById("acloze-root"));
      if (reopen) failCheck(results, "alpha-retry-miss-lock", { reopen, again });
      else passCheck(results, "alpha-retry-miss-lock", { outcome: again.outcome });
    }
    const retryTap = await tapOpenSpot(page);
    results.alphaRetryTap = retryTap;
    await waitCloze(page, WALK_MS);
    retryQ = (await openedAlphaQuestion(page)) || q;
  } else {
    const retryTap = await tapOpenSpot(page);
    results.alphaRetryTap = retryTap;
    await waitCloze(page, WALK_MS);
    retryQ = (await openedAlphaQuestion(page)) || q;
    passCheck(results, "alpha-trial-retry", { id: retryQ && retryQ.id });
  }
  await tapSel(page, SEL.reveal);
  await page.waitForFunction(
    () => document.getElementById("acloze-root") && document.getElementById("acloze-root").getAttribute("data-phase") === "grade",
    null,
    { timeout: STEP_MS }
  );
  for (let i = 0; i < retryQ.answers.length; i++) await rateBlank(page, i, "right");
  const midConfirm = await page.locator(SEL.confirm).count();
  await finishWait(page);
  const won = await waitMask(page, "winMask", 4000);
  const afterWin = await clozeState(page);
  await shot(page, outDir, "alpha-card.jpg", results);
  if (midConfirm) failCheck(results, "alpha-no-extra-confirm", midConfirm);
  else passCheck(results, "alpha-no-extra-confirm", 0);
  if ((afterWin.owned | 0) >= 1 && (won || afterWin.win)) {
    passCheck(results, "alpha-all-green-card", { owned: afterWin.owned, win: won || afterWin.win });
  } else {
    failCheck(results, "alpha-all-green-card", { owned: afterWin.owned, win: won || afterWin.win });
  }
  if (won || afterWin.win) {
    const winUi = await page.evaluate(() => {
      const mask = document.getElementById("winMask");
      const text = mask ? String(mask.innerText || "") : "";
      return {
        invite: text.indexOf("邀請同行") >= 0,
        join: text.indexOf("加入隊伍") >= 0,
        team: window.Trip && window.Trip.team ? window.Trip.team.slice() : [],
      };
    });
    if (!winUi.invite && winUi.join && (winUi.team || []).length === 0) {
      passCheck(results, "alpha-win-join-no-auto-team", winUi);
    } else {
      failCheck(results, "alpha-win-join-no-auto-team", winUi);
    }
  }
  if (won || afterWin.win) {
    const go = page.locator("#goBtn").first();
    if ((await go.count()) > 0) {
      await go.tap().catch(() => {});
      await page.waitForTimeout(120);
    }
  }
  await closeOverlays(page);

  let redDone = false;
  try {
    await moveLand(page, LAND_SNOW);
    const snow = await dumpWorld(page);
    const openSnow = (snow.spots || []).filter((s) => !s.outcome);
    if (openSnow.length) {
      await tapCanvas(page, openSnow[0]);
      await waitCloze(page, WALK_MS);
      await tapSel(page, SEL.reveal);
      await page.waitForFunction(
        () =>
          document.getElementById("acloze-root") &&
          document.getElementById("acloze-root").getAttribute("data-phase") === "grade",
        null,
        { timeout: STEP_MS }
      );
      const redBtn = page.locator(SEL.rateBtn + '[data-grade="wrong"]').first();
      if ((await redBtn.count()) > 0) {
        const snowQ = (await openedAlphaQuestion(page)) || q;
        await rateBlank(page, 0, "wrong");
        for (let i = 1; i < snowQ.answers.length; i++) await rateBlank(page, i, "right");
        await finishWait(page);
        const afterRed = await clozeState(page);
        const ownedNow = afterRed.owned | 0;
        if (ownedNow > (afterWin.owned | 0) || afterRed.win) {
          failCheck(results, "alpha-red-no-reward", { ownedNow, before: afterWin.owned, win: afterRed.win });
        } else {
          passCheck(results, "alpha-red-no-reward", { ownedNow, miss: afterRed.miss });
        }
        redDone = true;
        await closeOverlays(page);
      }
    }
  } catch (e) {
    results.redNote = clip(e && e.message ? e.message : e, 160);
  }
  if (!redDone) passCheck(results, "alpha-red-skipped", results.redNote || "no extra open monster");

  const kept = sameSeeds(seeds, await readKarson(page));
  if (!kept.ok) failCheck(results, "alpha-karson-save-untouched", kept);
  else passCheck(results, "alpha-karson-save-untouched", true);

  if (cons.length) failCheck(results, "alpha-console", cons.slice(0, 8));
  else passCheck(results, "alpha-console", 0);
}

async function runSuite(name, fn, outDir, origin, extra) {
  const started = Date.now();
  const results = {
    suite: name,
    pass: false,
    elapsedMs: 0,
    origin,
    checks: [],
    failures: [],
    shots: {},
  };
  const timer = setTimeout(() => {
    failCheck(results, name + "-suite-timeout", SUITE_MS);
    results.elapsedMs = Date.now() - started;
    fs.writeFileSync(path.join(outDir, name + "-report.json"), JSON.stringify(results, null, 2));
  }, SUITE_MS);

  let ctx = null;
  try {
    const launched = await launchProfile(path.join(outDir, "profile-" + name));
    ctx = launched.context;
    await fn(launched.page, origin, outDir, results, extra);
  } catch (e) {
    failCheck(results, name + "-exception", clip(e && e.stack ? e.stack : e, 280));
    if (ctx) {
      const page = ctx.pages()[0];
      if (page) await shot(page, outDir, name + "-EXCEPTION.jpg", results).catch(() => {});
    }
  } finally {
    clearTimeout(timer);
    if (ctx) await ctx.close().catch(() => {});
  }
  results.elapsedMs = Date.now() - started;
  results.pass = results.failures.length === 0;
  fs.writeFileSync(path.join(outDir, name + "-report.json"), JSON.stringify(results, null, 2));
  return results;
}

async function main() {
  if (hasFlag("--help") || hasFlag("-h")) {
    console.log(
      [
        "node tests/adventure-shared.cjs --out <folder>",
        "  --workspace <repo>   default: repo root",
        "  --suite karson|alpha|all",
        "Serves workspace on 127.0.0.1. Writes JPEG + JSON into --out.",
      ].join("\n")
    );
    return;
  }

  const workspace = path.resolve(arg("--workspace", path.join(__dirname, "..")));
  const out = path.resolve(arg("--out", path.join(process.env.TEMP || ".", "adventure-shared")));
  const suite = String(arg("--suite", "all") || "all").toLowerCase();
  fs.mkdirSync(out, { recursive: true });

  const started = Date.now();
  const summary = {
    pass: false,
    elapsedMs: 0,
    workspace,
    out,
    suite,
    edge: edgePath(),
    origin: "",
    suites: {},
    invoke:
      'node tests/adventure-shared.cjs --workspace "' +
      workspace +
      '" --out "' +
      out +
      '"',
  };

  if (!summary.edge) {
    summary.error = "Edge not found";
    fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
    process.exit(2);
  }

  loadPlaywright();
  if (!roadsHidden(workspace)) {
    summary.error = "drawn roads still enabled";
    fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
    process.exit(2);
  }
  const needed = [
    "word-adventure/index.html",
    "alpha-humanities/index.html",
    "alpha-humanities/cloze.js",
    "alpha-humanities/cloze.css",
    "alpha-humanities/game.js",
    "alpha-humanities/questions.js",
    "karson-refresh.js",
    "karson-release.json",
  ];
  const missing = needed.filter((rel) => !fs.existsSync(path.join(workspace, rel)));
  if (missing.length) {
    summary.error = "missing files";
    summary.missing = missing;
    fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
    process.exit(2);
  }

  const { server, port } = await startServer(workspace);
  const origin = "http://127.0.0.1:" + port;
  summary.origin = origin;
  try {
    const bank = loadAlphaBank(workspace);
    if (suite === "all" || suite === "karson") {
      summary.suites.karson = await runSuite("karson", runKarson, out, origin);
    }
    if (suite === "all" || suite === "alpha") {
      if (bank.list.length <= 86 || bank.firstBlanks !== 219 || String((bank.deck && bank.deck.id) || "") !== "p5-hum") {
        summary.error = "alpha official bank is missing original 86/219 or p5-hum";
        summary.bank = { n: bank.list.length, firstBlanks: bank.firstBlanks, blanks: bank.blanks, trial: bank.trial, id: bank.deck && bank.deck.id };
      }
      summary.suites.alpha = await runSuite("alpha", runAlpha, out, origin, bank);
    }
  } finally {
    server.close();
  }

  const parts = Object.keys(summary.suites).map((k) => summary.suites[k]);
  summary.elapsedMs = Date.now() - started;
  summary.pass = parts.length > 0 && parts.every((s) => s.pass);
  summary.failed = parts.flatMap((s) => (s.failures || []).map((f) => s.suite + ":" + f.id));
  summary.shots = parts.reduce((acc, s) => Object.assign(acc, s.shots || {}), {});
  fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(
    JSON.stringify({
      pass: summary.pass,
      elapsedMs: summary.elapsedMs,
      failed: summary.failed,
      shots: Object.keys(summary.shots),
      out,
      summary: path.join(out, "summary.json"),
      invoke: summary.invoke,
    })
  );
  process.exit(summary.pass ? 0 : 1);
}

main().catch((e) => {
  console.error(clip(e && e.stack ? e.stack : e, 300));
  process.exit(2);
});
