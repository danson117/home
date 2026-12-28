"use strict";

/**
 * Independent mobile/desktop QA for pet-house parent entry.
 * Karson word-adventure and Alpha humanities. Isolated headless Edge.
 * Fresh TEMP profile per game+viewport. Localhost only. Synthetic saves.
 * Direct game URL. Mobile uses tap; desktop uses mouse click.
 * Viewport emulation only — not a physical iPhone, Android, or desktop claim.
 *
 *   set PLAYWRIGHT_MODULE=C:\Users\Yanson\Documents\Codex\2026-12-23\skydive\work\node_modules\playwright
 *   node tests/parent-house-devices.cjs --out %TEMP%\house-devices
 *   node tests/parent-house-devices.cjs --suite karson|alpha|all --out %TEMP%\house-devices
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const os = require("os");

const PLAYWRIGHT_CANDIDATES = [
  process.env.PLAYWRIGHT_MODULE,
  "C:/Users/Yanson/Documents/Codex/2026-12-23/skydive/work/node_modules/playwright",
  "playwright",
].filter(Boolean);
const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

const STEP_MS = 8000;
const SUITE_MS = 180000;
const JPEG_Q = 42;
const MIXED_PW = "QaMix9k";
const PARENT_KEY = "family-adventure-parent-v1";

const DEVICES = [
  {
    id: "iphone",
    width: 375,
    height: 667,
    mobile: true,
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  },
  {
    id: "android",
    width: 360,
    height: 800,
    mobile: true,
    ua: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36",
  },
  {
    id: "desktop",
    width: 1280,
    height: 800,
    mobile: false,
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
  },
];

const GAMES = {
  karson: {
    id: "karson",
    gamePath: "/word-adventure/index.html?from=karson",
    extraWait: "karson",
    htmlRel: "word-adventure/index.html",
  },
  alpha: {
    id: "alpha",
    gamePath: "/alpha-humanities/index.html",
    extraWait: "alpha",
    htmlRel: "alpha-humanities/index.html",
  },
};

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

function attachConsole(page, bag) {
  page.on("pageerror", (err) => {
    bag.push({ type: "pageerror", text: clip(err && err.message ? err.message : err, 180) });
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = clip(msg.text(), 180);
    if (text.indexOf("ERR_NAME_NOT_RESOLVED") >= 0 || text.indexOf("net::ERR_FAILED") >= 0) return;
    bag.push({ type: "console", text });
  });
}

async function shot(page, outDir, name, results) {
  const dest = path.join(outDir, name);
  await page.screenshot({ path: dest, type: "jpeg", quality: JPEG_Q, scale: "css" });
  results.shots[name] = dest;
  return dest;
}

async function launchProfile(profile, device) {
  fs.mkdirSync(profile, { recursive: true });
  const { chromium } = loadPlaywright();
  const exe = edgePath();
  if (!exe) throw new Error("Edge not found");
  const vp = { width: device.width, height: device.height };
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: exe,
    viewport: vp,
    screen: vp,
    userAgent: device.ua,
    deviceScaleFactor: 1,
    isMobile: !!device.mobile,
    hasTouch: !!device.mobile,
    locale: "zh-HK",
    colorScheme: "light",
    headless: true,
    timeout: 20000,
    args: ["--disable-extensions", "--no-first-run", "--disable-sync", "--disable-background-networking"],
  });
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (
      url.indexOf("http://127.0.0.1") === 0 ||
      url.indexOf("data:") === 0 ||
      url.indexOf("blob:") === 0
    ) {
      return route.continue();
    }
    return route.abort();
  });
  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(STEP_MS);
  page.setDefaultNavigationTimeout(20000);
  return { context, page };
}

async function waitReady(page, extraWait) {
  await page.waitForSelector("#map", { timeout: 12000 });
  await page.waitForSelector("#careBtn", { state: "visible", timeout: 12000 });
  await page.waitForFunction(
    (needAlpha) =>
      window.Trip &&
      window.Care &&
      typeof window.Care.needsParentSetup === "function" &&
      (!needAlpha || window.AlphaCloze),
    extraWait === "alpha",
    { timeout: 12000 }
  );
}

async function actSel(page, sel, device) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  if (device.mobile) await loc.tap();
  else await loc.click();
}

async function fillSel(page, sel, value, device) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  if (device.mobile) await loc.tap();
  else await loc.click();
  await loc.fill(String(value));
}

async function maskOpen(page) {
  return page.evaluate(() => {
    const el = document.getElementById("reset37Mask");
    return !!(el && el.classList.contains("show"));
  });
}

async function houseOpen(page) {
  return page.evaluate(() => !!document.getElementById("careModal"));
}

async function foodOpen(page) {
  return page.evaluate(() => {
    const panel = document.getElementById("parentFood41");
    return !!(panel && !panel.hidden);
  });
}

async function energyOpen(page) {
  return page.evaluate(() => {
    const panel = document.getElementById("parentEnergyPanel");
    return !!(panel && !panel.hidden);
  });
}

async function needsSetup(page) {
  return page.evaluate(() => !!(window.Care && window.Care.needsParentSetup && window.Care.needsParentSetup()));
}

async function foodCount(page) {
  return page.evaluate(() => {
    try {
      const info = window.Care && window.Care.info ? window.Care.info() : null;
      return info ? info.food | 0 : 0;
    } catch (e) {
      return 0;
    }
  });
}

async function backToParentHome(page, device) {
  if (await energyOpen(page)) {
    await actSel(page, "#parentEnergyBack", device);
    await page.waitForTimeout(80);
  }
  if (await foodOpen(page)) {
    await actSel(page, "#parentFood41Back", device);
    await page.waitForTimeout(80);
  }
}

async function openHouse(page, device) {
  if (await houseOpen(page)) return;
  await actSel(page, "#careBtn", device);
  await page.waitForSelector("#careModal", { timeout: STEP_MS });
  await page.waitForSelector("#careModal .careTop #careParentBtn", { state: "visible", timeout: STEP_MS });
}

async function openParentFromHouse(page, device) {
  if (await maskOpen(page)) {
    await backToParentHome(page, device);
    return;
  }
  await openHouse(page, device);
  await actSel(page, "#careModal .careTop #careParentBtn", device);
  await page.waitForFunction(
    () => {
      const el = document.getElementById("reset37Mask");
      return !!(el && el.classList.contains("show"));
    },
    null,
    { timeout: STEP_MS }
  );
}

async function closeParent(page, device) {
  if (!(await maskOpen(page))) return;
  await backToParentHome(page, device);
  await actSel(page, "#reset37Cancel", device);
  await page.waitForFunction(
    () => {
      const el = document.getElementById("reset37Mask");
      return !(el && el.classList.contains("show"));
    },
    null,
    { timeout: STEP_MS }
  );
}

function boxInside(box, vw, vh, pad) {
  const p = pad == null ? 2 : pad;
  if (!box || box.missing) return false;
  if (box.w < 8 || box.h < 8) return false;
  if (box.x < -p || box.y < -p) return false;
  if (box.right > vw + p || box.bottom > vh + p) return false;
  return true;
}

async function layoutReport(page, sels) {
  return page.evaluate((want) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollW = document.documentElement.scrollWidth;
    const clientW = document.documentElement.clientWidth;
    const boxes = {};
    (want || []).forEach((sel) => {
      const el = document.querySelector(sel);
      if (!el) {
        boxes[sel] = { missing: true };
        return;
      }
      const st = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      boxes[sel] = {
        hidden: !!(el.hidden || st.display === "none" || st.visibility === "hidden"),
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        right: r.right,
        bottom: r.bottom,
      };
    });
    return { vw, vh, scrollW, clientW, overflowX: scrollW > clientW + 2, boxes };
  }, sels);
}

async function inspectParentBtn(page) {
  return page.evaluate(() => {
    const shown = (el) => {
      if (!el) return false;
      if (el.hidden) return false;
      const st = window.getComputedStyle(el);
      if (!st || st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const modal = document.getElementById("careModal");
    const top = modal ? modal.querySelector(".careTop") : null;
    const closeBtn = top ? top.querySelector(".careClose") : null;
    const btn = top ? top.querySelector("#careParentBtn") : null;
    const r = btn ? btn.getBoundingClientRect() : null;
    const cr = closeBtn ? closeBtn.getBoundingClientRect() : null;
    const topR = top ? top.getBoundingClientRect() : null;
    const text = btn ? String(btn.innerText || btn.textContent || "").replace(/\s+/g, "") : "";
    const acc =
      (btn && (btn.getAttribute("aria-label") || btn.getAttribute("title") || "")) ||
      (btn && btn.getAttribute("aria-labelledby")
        ? String((document.getElementById(btn.getAttribute("aria-labelledby")) || {}).textContent || "")
        : "");
    const hit = r
      ? document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))
      : null;
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      modal: !!modal,
      title: String((document.getElementById("careTitle") || {}).textContent || ""),
      count: document.querySelectorAll("#careParentBtn").length,
      inTop: top ? top.querySelectorAll("#careParentBtn").length : 0,
      visible: shown(btn),
      tag: btn ? btn.tagName : "",
      type: btn ? btn.getAttribute("type") || "" : "",
      aria: String(acc || "").trim(),
      text,
      hasSvg: !!(btn && btn.querySelector("svg")),
      w: r ? r.width : 0,
      h: r ? r.height : 0,
      x: r ? r.x : 0,
      y: r ? r.y : 0,
      right: r ? r.right : 0,
      bottom: r ? r.bottom : 0,
      closeLeft: cr ? cr.left : 0,
      closeRight: cr ? cr.right : 0,
      closeVisible: shown(closeBtn),
      topRight: topR ? topR.right : 0,
      topY: topR ? topR.y : 0,
      gap: r && cr ? cr.left - r.right : null,
      prevIsParent: !!(closeBtn && closeBtn.previousElementSibling === btn),
      hitInside: !!(hit && btn && (hit === btn || btn.contains(hit))),
      controls: Array.from((modal && modal.querySelectorAll("button")) || [])
        .slice(0, 12)
        .map((el) => {
          const b = el.getBoundingClientRect();
          return { id: el.id || "", cls: el.className || "", w: b.width, h: b.height, right: b.right, bottom: b.bottom };
        }),
    };
  });
}

function parentBtnOk(info) {
  if (!info || !info.modal) return false;
  if (info.title.indexOf("寵物屋") < 0) return false;
  if (info.count !== 1 || info.inTop !== 1) return false;
  if (!info.visible || info.tag !== "BUTTON") return false;
  if (!info.aria) return false;
  if (info.text) return false;
  if (!info.hasSvg) return false;
  if (info.w < 44 || info.h < 44) return false;
  if (!info.closeVisible) return false;
  if (!(info.x > info.vw * 0.4)) return false;
  if (!(info.right <= info.closeLeft + 2)) return false;
  if (info.gap == null || info.gap < -1 || info.gap > 28) return false;
  if (!info.prevIsParent) return false;
  if (info.y > 110) return false;
  if (info.right > info.vw + 2 || info.bottom > info.vh + 2) return false;
  if (info.closeRight > info.vw + 2) return false;
  if (!info.hitInside) return false;
  return true;
}

async function fieldState(page, ids) {
  return page.evaluate((want) => {
    const active = document.activeElement;
    const fields = {};
    (want || []).forEach((id) => {
      const el = document.getElementById(id);
      const wrapHidden = !!(el && el.closest && el.closest("[hidden]"));
      fields[id] = el
        ? {
            inputmode: String(el.getAttribute("inputmode") || ""),
            type: String(el.getAttribute("type") || el.type || ""),
            hiddenWrap: wrapHidden,
            visible: !wrapHidden && !el.hidden,
          }
        : null;
    });
    return {
      activeId: active && active.id ? String(active.id) : "",
      fields,
    };
  }, ids);
}

async function assertPasswordForm(page, results, prefix, kind) {
  const ids =
    kind === "food-setup"
      ? ["parentFood41Pw", "parentFood41Pw2"]
      : kind === "food"
        ? ["parentFood41Pw"]
        : ["parentEnergyPw"];
  const wantFocus = kind === "energy" ? "parentEnergyPw" : "parentFood41Pw";
  const state = await fieldState(page, ids);
  const numericOk = ids.every(
    (id) => state.fields[id] && state.fields[id].inputmode === "numeric" && state.fields[id].visible
  );
  if (numericOk) passCheck(results, prefix + "-" + kind + "-numeric", { ids, activeId: state.activeId });
  else failCheck(results, prefix + "-" + kind + "-numeric", state);
  if (state.activeId === wantFocus) passCheck(results, prefix + "-" + kind + "-autofocus", state.activeId);
  else failCheck(results, prefix + "-" + kind + "-autofocus", { wantFocus, activeId: state.activeId });
}

async function waitFoodIdle(page) {
  await page.waitForFunction(
    () => {
      const btn = document.getElementById("parentFood41Go");
      return !btn || !btn.disabled;
    },
    null,
    { timeout: STEP_MS }
  );
}

async function runDevice(page, origin, outDir, results, game, device) {
  const prefix = game.id + "-" + device.id;
  const cons = [];
  attachConsole(page, cons);

  await page.goto(origin + game.gamePath, { waitUntil: "domcontentloaded" });
  await waitReady(page, game.extraWait);
  await page.waitForTimeout(400);

  const hrefOk = await page.evaluate((p) => location.pathname + location.search === p || location.href.indexOf(p) >= 0, game.gamePath);
  if (hrefOk) passCheck(results, prefix + "-direct-nav", game.gamePath);
  else failCheck(results, prefix + "-direct-nav", await page.evaluate(() => location.href));

  const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  if (vp.w === device.width && vp.h === device.height) passCheck(results, prefix + "-viewport", vp);
  else failCheck(results, prefix + "-viewport", { got: vp, want: { w: device.width, h: device.height } });

  await openHouse(page, device);
  const entry = await inspectParentBtn(page);
  await shot(page, outDir, prefix + "-house-header.jpg", results);
  if (parentBtnOk(entry)) passCheck(results, prefix + "-parent-btn", { aria: entry.aria, w: entry.w, h: entry.h });
  else failCheck(results, prefix + "-parent-btn", entry);

  const houseLayout = await layoutReport(page, [
    "#careModal .careTop",
    "#careModal .careTop #careParentBtn",
    "#careModal .careClose",
    "#careBtn",
  ]);
  const houseClipOk =
    !houseLayout.overflowX &&
    boxInside(houseLayout.boxes["#careModal .careTop #careParentBtn"], houseLayout.vw, houseLayout.vh) &&
    boxInside(houseLayout.boxes["#careModal .careClose"], houseLayout.vw, houseLayout.vh);
  if (houseClipOk) passCheck(results, prefix + "-house-no-overflow", { overflowX: houseLayout.overflowX });
  else failCheck(results, prefix + "-house-no-overflow", houseLayout);

  await openParentFromHouse(page, device);
  const surface = await page.evaluate(() => {
    const shown = (id) => {
      const el = document.getElementById(id);
      if (!el || el.hidden) return false;
      const st = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return st.display !== "none" && st.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };
    return {
      mask: !!(document.getElementById("reset37Mask") && document.getElementById("reset37Mask").classList.contains("show")),
      food: shown("reset37Food"),
      energy: shown("reset37Energy"),
      cancel: shown("reset37Cancel"),
      foodText: String((document.getElementById("reset37Food") || {}).textContent || "").trim(),
      energyText: String((document.getElementById("reset37Energy") || {}).textContent || "").trim(),
    };
  });
  await shot(page, outDir, prefix + "-parent-controls.jpg", results);
  if (surface.mask && surface.food && surface.energy && surface.cancel) {
    passCheck(results, prefix + "-food-energy-visible", surface);
  } else failCheck(results, prefix + "-food-energy-visible", surface);

  const parentLayout = await layoutReport(page, ["#reset37Sheet", "#reset37Food", "#reset37Energy", "#reset37Cancel"]);
  const parentClipOk =
    !parentLayout.overflowX &&
    boxInside(parentLayout.boxes["#reset37Food"], parentLayout.vw, parentLayout.vh) &&
    boxInside(parentLayout.boxes["#reset37Energy"], parentLayout.vw, parentLayout.vh) &&
    boxInside(parentLayout.boxes["#reset37Cancel"], parentLayout.vw, parentLayout.vh);
  if (parentClipOk) passCheck(results, prefix + "-parent-no-overflow", { overflowX: parentLayout.overflowX });
  else failCheck(results, prefix + "-parent-no-overflow", parentLayout);

  const setupNeeded = await needsSetup(page);
  await actSel(page, "#reset37Food", device);
  await page.waitForSelector("#parentFood41", { state: "visible", timeout: STEP_MS });
  if (setupNeeded) {
    await assertPasswordForm(page, results, prefix, "food-setup");
    await shot(page, outDir, prefix + "-food-setup.jpg", results);
    const foodBeforeSetup = await foodCount(page);
    await fillSel(page, "#parentFood41Pw", MIXED_PW, device);
    await fillSel(page, "#parentFood41Pw2", MIXED_PW, device);
    await actSel(page, "#parentFood41Go", device);
    await waitFoodIdle(page);
    await page.waitForTimeout(120);
    const stillSetup = await needsSetup(page);
    const foodAfterSetup = await foodCount(page);
    if (!stillSetup && foodAfterSetup === foodBeforeSetup) {
      passCheck(results, prefix + "-mixed-setup", { foodUnchanged: true });
    } else {
      failCheck(results, prefix + "-mixed-setup", { stillSetup, foodBeforeSetup, foodAfterSetup });
    }
    if (await foodOpen(page)) {
      await assertPasswordForm(page, results, prefix, "food");
    } else {
      await backToParentHome(page, device);
      await actSel(page, "#reset37Food", device);
      await page.waitForSelector("#parentFood41", { state: "visible", timeout: STEP_MS });
      await assertPasswordForm(page, results, prefix, "food");
    }
  } else {
    await assertPasswordForm(page, results, prefix, "food");
  }

  await actSel(page, "#parentFood41Back", device);
  await page.waitForTimeout(80);
  const foodCancelled = !(await foodOpen(page)) && (await maskOpen(page));
  if (foodCancelled) passCheck(results, prefix + "-food-cancel", true);
  else failCheck(results, prefix + "-food-cancel", { foodOpen: await foodOpen(page), mask: await maskOpen(page) });

  await actSel(page, "#reset37Energy", device);
  await page.waitForSelector("#parentEnergyPanel", { state: "visible", timeout: STEP_MS });
  await assertPasswordForm(page, results, prefix, "energy");
  await shot(page, outDir, prefix + "-energy.jpg", results);
  await actSel(page, "#parentEnergyBack", device);
  await page.waitForTimeout(80);
  const energyCancelled = !(await energyOpen(page)) && (await maskOpen(page));
  if (energyCancelled) passCheck(results, prefix + "-energy-cancel", true);
  else failCheck(results, prefix + "-energy-cancel", { energyOpen: await energyOpen(page), mask: await maskOpen(page) });

  const foodBeforeAdd = await foodCount(page);
  await actSel(page, "#reset37Food", device);
  await page.waitForSelector("#parentFood41", { state: "visible", timeout: STEP_MS });
  await fillSel(page, "#parentFood41Qty", "1", device);
  await fillSel(page, "#parentFood41Pw", MIXED_PW, device);
  await actSel(page, "#parentFood41Go", device);
  await waitFoodIdle(page);
  await page.waitForTimeout(120);
  const foodAfterAdd = await foodCount(page);
  if (foodAfterAdd === foodBeforeAdd + 1) passCheck(results, prefix + "-mixed-usable", { added: 1 });
  else failCheck(results, prefix + "-mixed-usable", { foodBeforeAdd, foodAfterAdd });

  await backToParentHome(page, device);
  await closeParent(page, device);
  const parentClosed = !(await maskOpen(page)) && (await houseOpen(page));
  if (parentClosed) passCheck(results, prefix + "-parent-cancel", true);
  else failCheck(results, prefix + "-parent-cancel", { mask: await maskOpen(page), house: await houseOpen(page) });

  await actSel(page, "#careModal .careClose", device);
  await page.waitForFunction(() => !document.getElementById("careModal"), null, { timeout: STEP_MS });
  if (!(await houseOpen(page))) passCheck(results, prefix + "-house-close", true);
  else failCheck(results, prefix + "-house-close", true);

  const stored = await page.evaluate((key) => !!localStorage.getItem(key), PARENT_KEY);
  if (stored) passCheck(results, prefix + "-parent-key-present", true);
  else failCheck(results, prefix + "-parent-key-present", false);

  if (cons.length) failCheck(results, prefix + "-console", cons.slice(0, 8));
  else passCheck(results, prefix + "-console", { errors: 0 });
}

async function runSuite(name, fn, outDir, origin) {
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

  try {
    await fn(results);
  } catch (e) {
    failCheck(results, name + "-exception", clip(e && e.stack ? e.stack : e, 360));
  } finally {
    clearTimeout(timer);
  }
  results.elapsedMs = Date.now() - started;
  results.pass = results.failures.length === 0;
  fs.writeFileSync(path.join(outDir, name + "-report.json"), JSON.stringify(results, null, 2));
  return results;
}

async function runGameDevices(game, outDir, origin, results) {
  for (const device of DEVICES) {
    const launched = await launchProfile(path.join(outDir, "profile-" + game.id + "-" + device.id), device);
    try {
      await runDevice(launched.page, origin, outDir, results, game, device);
    } catch (e) {
      failCheck(results, game.id + "-" + device.id + "-exception", clip(e && e.stack ? e.stack : e, 360));
      await shot(launched.page, outDir, game.id + "-" + device.id + "-EXCEPTION.jpg", results).catch(() => {});
    } finally {
      await launched.context.close().catch(() => {});
    }
  }
}

async function main() {
  if (hasFlag("--help") || hasFlag("-h")) {
    console.log(
      [
        "node tests/parent-house-devices.cjs --out <folder>",
        "  --workspace <repo>   default: repo root",
        "  --suite karson|alpha|all",
        "Serves workspace on 127.0.0.1. Writes JPEG + JSON into --out.",
      ].join("\n")
    );
    return;
  }

  const workspace = path.resolve(arg("--workspace", path.join(__dirname, "..")));
  const out = path.resolve(arg("--out", path.join(process.env.TEMP || os.tmpdir(), "house-devices")));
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
    note: "Headless Edge viewport emulation only. Not a physical device test.",
    suites: {},
    invoke: 'node tests/parent-house-devices.cjs --workspace "' + workspace + '" --out "' + out + '"',
  };

  if (!summary.edge) {
    summary.error = "Edge not found";
    fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
    process.exit(2);
  }

  loadPlaywright();
  const needed = ["word-adventure/index.html", "alpha-humanities/index.html"];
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
    if (suite === "all" || suite === "karson") {
      summary.suites.karson = await runSuite(
        "karson",
        (results) => runGameDevices(GAMES.karson, out, origin, results),
        out,
        origin
      );
    }
    if (suite === "all" || suite === "alpha") {
      summary.suites.alpha = await runSuite(
        "alpha",
        (results) => runGameDevices(GAMES.alpha, out, origin, results),
        out,
        origin
      );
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
