"use strict";

/**
 * Browser QA: parent energy deduction for Karson word-adventure and Alpha humanities.
 * Isolated headless Edge. Fresh TEMP profile. Localhost only. No repo writes.
 * Hub menu taps only (no scripted click fallback). Clock frozen at daytime.
 * Food/energy open from 寵物屋 #careParentBtn. Map parent keeps reset/backup only.
 *
 *   set PLAYWRIGHT_MODULE=C:\Users\Yanson\Documents\Codex\2026-12-23\skydive\work\node_modules\playwright
 *   node tests/parent-energy-flow.cjs --out %TEMP%\parent-energy44
 *   node tests/parent-energy-flow.cjs --suite karson|alpha|all --out %TEMP%\parent-energy44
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

const IPAD_LAND = { width: 1024, height: 768 };
const IPAD_PORT = { width: 768, height: 1024 };
const STEP_MS = 8000;
const SUITE_MS = 300000;
const JPEG_Q = 42;
const INIT_WAIT_MS = 3000;
const PARENT_PW = "parent-ok1";
const PARENT_KEY = "family-adventure-parent-v1";
const FIXED_DAY = new Date(2026, 5, 1, 10, 0, 0, 0);
const HOUR = 3600000;
const HP_H = 13;

const KARSON_KEYS = [
  "xiaolong-v36",
  "xiaolong-v36-hw",
  "xiaolong-v36-rawbak",
  "xiaolong-v36-care",
  "xiaolong-v36-explore",
  "xiaolong-v36-nolegacy",
  "v36-rare",
  "v36-rare-hw",
  "xiaolong-ask36",
  "xiaolong-explore-v1",
  "xiaolong-card-only",
];
const ALPHA_KEYS = [
  "alpha-hum-v36",
  "alpha-hum-v36-hw",
  "alpha-hum-v36-rawbak",
  "alpha-hum-v36-care",
  "alpha-hum-v36-explore",
  "alpha-hum-v36-nolegacy",
  "alpha-hum-rare",
  "alpha-hum-rare-hw",
];
const KARSON_HUB_KEYS = [
  "karson-hub-last-page",
  "karson-refresh:cool",
  "zh-lexlist-off-v1",
  "zh-lexlist-view-v1",
  "flashcard_profiles",
  "flashcard_current_profile",
  "mathMistakes",
  "en-vocab-last-theme",
  "paul-party-learned-words-v1",
  "paul-party-learned-words",
  "karson-zh-flash-vocab-batch",
  "karson-kinship-v1",
];
const ALPHA_HUB_KEYS = [
  "alpha-hub-last-page",
  "alpha-juanduan-progress-v1",
  "alpha-cuoyao-progress-v1",
  "alpha-fendian-progress-v1",
  "alpha-spelling-progress-v1",
  "flashcard_profiles",
  "flashcard_current_profile",
  "p56_essay_read_count_v1",
  "p56_essay_user_highlights_v1",
  "p56_essay_custom_notes_v1",
  "p56_vocab_removed_v1",
  "essay-font",
  "essay-dark",
  "essay_highlights_v2",
  "essay_custom_notes_v1",
  "essay_topic_order_v1",
  "alphaMathMistakesFourOps",
  "alpha-zh-flash-vocab-batch",
];

const GAMES = {
  karson: {
    id: "karson",
    hub: "/Karson_Learn.html",
    href: "./word-adventure/index.html?from=karson",
    gamePath: "/word-adventure/index.html?from=karson",
    tripKey: "xiaolong-v36",
    careKey: "xiaolong-v36-care",
    otherKeys: ALPHA_KEYS,
    version: "4.7",
    extraWait: "karson",
    htmlRel: "word-adventure/index.html",
    knownKeys: KARSON_KEYS.concat(KARSON_HUB_KEYS),
  },
  alpha: {
    id: "alpha",
    hub: "/Alpha_Learn.html",
    href: "./alpha-humanities/index.html",
    gamePath: "/alpha-humanities/index.html",
    tripKey: "alpha-hum-v36",
    careKey: "alpha-hum-v36-care",
    otherKeys: KARSON_KEYS,
    version: "5.28",
    extraWait: "alpha",
    htmlRel: "alpha-humanities/index.html",
    knownKeys: ALPHA_KEYS.concat(ALPHA_HUB_KEYS),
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
  if (file.endsWith(".js") || file.endsWith(".mjs")) return "text/javascript; charset=utf-8";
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
    if (text.indexOf("ERR_NAME_NOT_RESOLVED") >= 0) {
      bag.dns = bag.dns || [];
      bag.dns.push(text);
      return;
    }
    bag.push({ type: "console", text });
  });
}

async function shot(page, outDir, name, results) {
  const dest = path.join(outDir, name);
  await page.screenshot({ path: dest, type: "jpeg", quality: JPEG_Q, scale: "css" });
  results.shots[name] = dest;
  return dest;
}

async function freezeDayClock(page) {
  if (page.clock && typeof page.clock.setFixedTime === "function") {
    await page.clock.setFixedTime(FIXED_DAY);
    return "playwright-clock";
  }
  await page.addInitScript((ms) => {
    const RealDate = Date;
    function FakeDate() {
      if (!(this instanceof FakeDate)) return new RealDate(ms).toString();
      if (arguments.length === 0) return new RealDate(ms);
      const args = [null].concat(Array.prototype.slice.call(arguments));
      return new (Function.prototype.bind.apply(RealDate, args))();
    }
    FakeDate.now = function () {
      return ms;
    };
    FakeDate.parse = RealDate.parse;
    FakeDate.UTC = RealDate.UTC;
    FakeDate.prototype = RealDate.prototype;
    window.Date = FakeDate;
  }, FIXED_DAY.getTime());
  return "date-now-init";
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
    // Prevent the disposable hub from contacting live sync services.
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost", "--disable-extensions", "--no-first-run", "--disable-sync", "--disable-background-networking"],
  });
  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(STEP_MS);
  page.setDefaultNavigationTimeout(20000);
  const clockHow = await freezeDayClock(page);
  return { context, page, clockHow };
}

async function waitReady(page, extraWait) {
  await page.waitForSelector("#map", { timeout: 12000 });
  await page.waitForFunction(
    (needAlpha) =>
      window.Trip &&
      window.World &&
      typeof window.World.debug === "function" &&
      typeof window.Trip.move === "function" &&
      window.Care &&
      (!needAlpha || window.AlphaCloze),
    extraWait === "alpha",
    { timeout: 12000 }
  );
}

async function waitAfterInit(page, extraWait) {
  await waitReady(page, extraWait);
  await page.waitForTimeout(INIT_WAIT_MS);
  await waitReady(page, extraWait);
}

async function tapSel(page, sel) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  await loc.tap();
}

async function fillSel(page, sel, value) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  await loc.tap();
  await loc.fill(String(value));
}

async function closeIfShown(page, id, closeSel) {
  const open = await page.evaluate((mid) => {
    const el = document.getElementById(mid);
    return !!(el && el.classList && el.classList.contains("show"));
  }, id);
  if (!open) return false;
  await tapSel(page, closeSel).catch(() => {});
  await page.waitForTimeout(80);
  return true;
}

async function careHouseOpen(page) {
  return page.evaluate(() => !!document.getElementById("careModal"));
}

async function closeCareHouse(page) {
  if (!(await careHouseOpen(page))) return;
  if (await parentDialogOpen(page)) await closeParentSettings(page);
  await tapSel(page, "#careModal .careClose");
  await page.waitForFunction(() => !document.getElementById("careModal"), null, { timeout: STEP_MS });
}

async function openCareHouse(page) {
  await closeIfShown(page, "mapMask", "#mapClose");
  if (await careHouseOpen(page)) return;
  await tapSel(page, "#careBtn");
  await page.waitForSelector("#careModal", { timeout: STEP_MS });
  await page.waitForSelector("#careModal .careTop #careParentBtn", { state: "visible", timeout: STEP_MS });
}

async function careParentEntry(page) {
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
    const nodes = Array.from(document.querySelectorAll("#careParentBtn"));
    const inTop = top ? Array.from(top.querySelectorAll("#careParentBtn")) : [];
    const btn = inTop[0] || nodes[0] || null;
    const r = btn ? btn.getBoundingClientRect() : null;
    const cr = closeBtn ? closeBtn.getBoundingClientRect() : null;
    const topR = top ? top.getBoundingClientRect() : null;
    const text = btn ? String(btn.innerText || btn.textContent || "").replace(/\s+/g, "") : "";
    const svg = btn ? btn.querySelector("svg") : null;
    let between = 0;
    if (top && btn && closeBtn) {
      Array.from(top.children).forEach((el) => {
        if (el === btn || el === closeBtn) return;
        const er = el.getBoundingClientRect();
        if (er.width <= 0 || er.height <= 0) return;
        if (er.left >= r.right - 1 && er.right <= cr.left + 1) between += 1;
      });
    }
    const hit = r
      ? document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))
      : null;
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      modal: !!modal,
      title: String((document.getElementById("careTitle") || {}).textContent || ""),
      count: nodes.length,
      inTop: inTop.length,
      visible: shown(btn),
      tag: btn ? btn.tagName : "",
      type: btn ? btn.getAttribute("type") || "" : "",
      aria: btn ? String(btn.getAttribute("aria-label") || "") : "",
      text,
      hasSvg: !!svg,
      w: r ? r.width : 0,
      h: r ? r.height : 0,
      x: r ? r.x : 0,
      y: r ? r.y : 0,
      right: r ? r.right : 0,
      closeLeft: cr ? cr.left : 0,
      closeRight: cr ? cr.right : 0,
      closeVisible: shown(closeBtn),
      topRight: topR ? topR.right : 0,
      topY: topR ? topR.y : 0,
      gap: r && cr ? cr.left - r.right : null,
      between,
      hitId: hit ? hit.id || "" : "",
      hitInside: !!(hit && btn && (hit === btn || btn.contains(hit))),
      prevIsParent: !!(closeBtn && closeBtn.previousElementSibling === btn),
    };
  });
}

function careParentEntryOk(info) {
  if (!info || !info.modal) return false;
  if (info.title.indexOf("寵物屋") < 0) return false;
  if (info.count !== 1 || info.inTop !== 1) return false;
  if (!info.visible || info.tag !== "BUTTON") return false;
  if (info.aria !== "家長設定") return false;
  if (info.text) return false;
  if (!info.hasSvg) return false;
  if (info.w < 44 || info.h < 44) return false;
  if (!info.closeVisible) return false;
  if (!(info.x > info.vw * 0.45)) return false;
  if (!(info.right <= info.closeLeft + 2)) return false;
  if (info.gap == null || info.gap < -1 || info.gap > 24) return false;
  if (info.between) return false;
  if (!info.prevIsParent) return false;
  if (info.y > 96) return false;
  if (!info.hitInside) return false;
  return true;
}

async function parentSurface(page) {
  return page.evaluate(() => {
    const shown = (el) => {
      if (!el) return false;
      if (el.hidden) return false;
      const st = window.getComputedStyle(el);
      if (!st || st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const mask = document.getElementById("reset37Mask");
    const care = document.getElementById("careModal");
    const foodBtn = document.getElementById("reset37Food");
    const energyBtn = document.getElementById("reset37Energy");
    const goBtn = document.getElementById("reset37Go");
    const bak = document.getElementById("cardBak38Panel");
    const exp = document.getElementById("cardBak38Export");
    const imp = document.getElementById("cardBak38Import");
    const foodPanel = document.getElementById("parentFood41");
    const energyPanel = document.getElementById("parentEnergyPanel");
    const maskZ = mask ? Number(window.getComputedStyle(mask).zIndex) || 0 : 0;
    const careZ = care ? Number(window.getComputedStyle(care).zIndex) || 0 : 0;
    const foodHit = shown(foodBtn)
      ? document.elementFromPoint(
          Math.round(foodBtn.getBoundingClientRect().left + foodBtn.getBoundingClientRect().width / 2),
          Math.round(foodBtn.getBoundingClientRect().top + foodBtn.getBoundingClientRect().height / 2)
        )
      : null;
    return {
      maskShow: !!(mask && mask.classList.contains("show")),
      careOpen: !!care,
      maskZ,
      careZ,
      title: String((document.getElementById("reset37Title") || {}).textContent || ""),
      foodBtn: shown(foodBtn),
      energyBtn: shown(energyBtn),
      foodText: foodBtn ? String(foodBtn.textContent || "").trim() : "",
      energyText: energyBtn ? String(energyBtn.textContent || "").trim() : "",
      goBtn: shown(goBtn),
      goText: goBtn ? String(goBtn.textContent || "").trim() : "",
      bak: shown(bak),
      exportBtn: shown(exp),
      importBtn: shown(imp),
      foodPanel: shown(foodPanel),
      energyPanel: shown(energyPanel),
      foodHitInside: !!(foodHit && foodBtn && (foodHit === foodBtn || foodBtn.contains(foodHit))),
    };
  });
}

async function formFieldState(page, ids) {
  return page.evaluate((want) => {
    const active = document.activeElement;
    const fields = {};
    (want || []).forEach((id) => {
      const el = document.getElementById(id);
      fields[id] = el
        ? {
            inputmode: String(el.getAttribute("inputmode") || ""),
            type: String(el.getAttribute("type") || el.type || ""),
            hiddenWrap: !!(el.closest && el.closest("[hidden]")),
          }
        : null;
    });
    return {
      activeId: active && active.id ? String(active.id) : "",
      activeTag: active ? String(active.tagName || "") : "",
      fields,
    };
  }, ids);
}

async function assertFormOpen(page, results, prefix, kind) {
  const ids =
    kind === "food-setup"
      ? ["parentFood41Pw", "parentFood41Pw2"]
      : kind === "food"
        ? ["parentFood41Pw"]
        : ["parentEnergyPw"];
  const wantFocus = kind === "energy" ? "parentEnergyPw" : "parentFood41Pw";
  const state = await formFieldState(page, ids.concat(["parentFood41Pw2"]));
  const numericOk = ids.every((id) => state.fields[id] && state.fields[id].inputmode === "numeric");
  if (numericOk) passCheck(results, prefix + "-" + kind + "-password-inputmode", state.fields);
  else failCheck(results, prefix + "-" + kind + "-password-inputmode", state.fields);
  if (state.activeId === wantFocus) passCheck(results, prefix + "-" + kind + "-open-focus", state.activeId);
  else failCheck(results, prefix + "-" + kind + "-open-focus", state);
  await tapSel(page, "#" + wantFocus);
  const tapped = await formFieldState(page, [wantFocus]);
  if (tapped.activeId === wantFocus) passCheck(results, prefix + "-" + kind + "-tap-focus", tapped.activeId);
  else failCheck(results, prefix + "-" + kind + "-tap-focus", tapped);
  if (kind === "food-setup") {
    await tapSel(page, "#parentFood41Pw2");
    const confirmTap = await formFieldState(page, ["parentFood41Pw2"]);
    if (confirmTap.activeId === "parentFood41Pw2") {
      passCheck(results, prefix + "-food-setup-confirm-tap-focus", confirmTap.activeId);
    } else {
      failCheck(results, prefix + "-food-setup-confirm-tap-focus", confirmTap);
    }
  }
}

async function careViewState(page) {
  return page.evaluate(() => {
    const modal = document.getElementById("careModal");
    const food = modal ? modal.querySelector(".careFood") : null;
    const cards = modal ? Array.from(modal.querySelectorAll(".careCard")) : [];
    const metas = cards.map((card) => {
      const meta = card.querySelector(".careMeta");
      return meta ? String(meta.textContent || "") : "";
    });
    const teamLine = modal
      ? Array.from(modal.querySelectorAll(".careMeta"))
          .map((el) => String(el.textContent || ""))
          .filter((t) => t.indexOf("出遊隊伍") >= 0)[0] || ""
      : "";
    return {
      open: !!modal,
      foodText: food ? String(food.textContent || "").trim() : "",
      cards: cards.length,
      metas,
      teamLine,
      parentCount: document.querySelectorAll("#careParentBtn").length,
    };
  });
}

function petRec(snap, pet) {
  return (snap.pets && (snap.pets[pet] || snap.pets[String(pet)])) || null;
}

function sameTeam(a, b) {
  const x = (a || []).map((n) => n | 0);
  const y = (b || []).map((n) => n | 0);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

function near(a, b, eps) {
  return Math.abs(Number(a) - Number(b)) <= (eps == null ? 0.2 : eps);
}

async function snapshot(page, game) {
  return page.evaluate((g) => {
    const tripRaw = localStorage.getItem(g.tripKey);
    const careRaw = localStorage.getItem(g.careKey);
    let trip = null;
    let care = null;
    try {
      trip = tripRaw ? JSON.parse(tripRaw) : null;
    } catch (e) {
      trip = { parse: false };
    }
    try {
      care = careRaw ? JSON.parse(careRaw) : null;
    } catch (e) {
      care = { parse: false };
    }
    const team = window.Trip && window.Trip.team ? window.Trip.team.slice() : [];
    const marks = window.Trip && window.Trip.marks ? Array.prototype.slice.call(window.Trip.marks) : [];
    const pets = {};
    if (care && care.pets && typeof care.pets === "object") {
      Object.keys(care.pets).forEach((k) => {
        const rec = care.pets[k] || {};
        pets[k] = {
          alive: !!rec.alive,
          seen: !!rec.seen,
          energy: Number(rec.energy),
          hp: Number(rec.hp),
          badge: rec.badge || "",
        };
      });
    }
    const other = {};
    g.otherKeys.forEach((k) => {
      other[k] = localStorage.getItem(k);
    });
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    const boxes = Array.from(document.querySelectorAll("[data-energy-pet]")).map((el) => ({
      id: Number(el.getAttribute("data-energy-pet")),
      checked: !!el.checked,
      tag: el.tagName,
      type: el.getAttribute("type") || "",
    }));
    const preview = document.getElementById("parentEnergyPreview");
    const status = document.getElementById("parentEnergyStatus");
    const panel = document.getElementById("parentEnergyPanel");
    const energyBtn = document.getElementById("reset37Energy");
    const foodBtn = document.getElementById("reset37Food");
    return {
      team,
      marks,
      food: care ? care.food | 0 : 0,
      lastTick: care ? care.lastTick : null,
      careV: care ? care.careV | 0 : 0,
      pets,
      other,
      keys,
      href: location.href,
      badge: String((document.getElementById("relBadge") || {}).textContent || ""),
      now: Date.now(),
      hour: new Date().getHours(),
      needsSetup: !!(window.Care && window.Care.needsParentSetup && window.Care.needsParentSetup()),
      hasDeduct: !!(window.Care && typeof window.Care.parentDeductEnergy === "function"),
      parentKey: localStorage.getItem("family-adventure-parent-v1"),
      boxes,
      preview: preview ? String(preview.textContent || "") : "",
      status: status ? String(status.textContent || "") : "",
      panelHidden: panel ? !!panel.hidden : true,
      energyBtnText: energyBtn ? String(energyBtn.textContent || "").trim() : "",
      foodBtnText: foodBtn ? String(foodBtn.textContent || "").trim() : "",
      foodBtnVisible: !!(foodBtn && !foodBtn.hidden),
      goText: (function () {
        const go = document.getElementById("parentEnergyGo");
        return go ? String(go.textContent || "").trim() : "";
      })(),
      receipt: (function () {
        const el =
          document.getElementById("parentEnergyReceipt") ||
          document.getElementById("parentEnergyLog") ||
          document.querySelector("[data-energy-receipt]");
        return el ? String(el.textContent || "").trim() : "";
      })(),
    };
  }, game);
}

async function pickPets(page) {
  return page.evaluate(() => {
    const words = window.WORDS || [];
    function petOf(id) {
      const w = words[id];
      let p = w && w.pet != null ? w.pet | 0 : id | 0;
      if (typeof window.petId === "function") {
        try {
          const ident = window.petId(p);
          if (ident != null && isFinite(Number(ident))) p = ident | 0;
        } catch (e) {}
      }
      return p;
    }
    const byPet = {};
    for (let i = 0; i < words.length; i++) {
      const pet = petOf(i);
      if (byPet[pet] == null) byPet[pet] = i;
    }
    const pets = Object.keys(byPet)
      .map((k) => k | 0)
      .sort((a, b) => a - b);
    return { pets, byPet, n: words.length, hasZero: pets.indexOf(0) >= 0 };
  });
}

async function seedFixture(page, game, spec) {
  await page.evaluate(
    (payload) => {
      const words = window.WORDS || [];
      const n = words.length;
      const marks = [];
      for (let i = 0; i < n; i++) marks.push(0);
      const wordIds = words.map((w) => (w && w.word ? String(w.word) : ""));
      function petOf(id) {
        const w = words[id];
        let p = w && w.pet != null ? w.pet | 0 : id | 0;
        if (typeof window.petId === "function") {
          try {
            const ident = window.petId(p);
            if (ident != null && isFinite(Number(ident))) p = ident | 0;
          } catch (e) {}
        }
        return p;
      }
      const ownedPets = {};
      (payload.ownedPets || []).forEach((pet) => {
        ownedPets[pet] = true;
      });
      (payload.ownedIds || []).forEach((id) => {
        if (id >= 0 && id < n) marks[id] = 1;
        ownedPets[petOf(id)] = true;
      });
      for (let i = 0; i < n; i++) {
        if (ownedPets[petOf(i)]) marks[i] = Math.max(marks[i], 1);
      }
      const trip = {
        mode: "easy",
        level: 0,
        wave: 0,
        round: 1,
        marks,
        words: wordIds,
        team: (payload.team || []).slice(),
        batch: [],
        hold: false,
        missId: -1,
        missSlot: -1,
        missIds: [],
        missSkip: {},
        outcomes: {},
        freshMiss: [],
        gap: false,
        gapSeen: [],
      };
      const pets = {};
      Object.keys(payload.pets || {}).forEach((k) => {
        const rec = payload.pets[k] || {};
        pets[k] = {
          alive: rec.alive !== false,
          seen: true,
          energy: rec.energy == null ? 80 : rec.energy,
          hp: rec.hp == null ? 70 : rec.hp,
          badge: rec.badge || "",
          gone: "",
          fleeRoll: null,
          hp0: null,
        };
      });
      const care = {
        food: payload.food == null ? 12 : payload.food,
        pets,
        bag: payload.bag || [],
        lastTick: payload.lastTick || Date.now(),
        seeded: true,
        heroId: payload.heroId == null ? -1 : payload.heroId,
        swaps: 0,
        careV: payload.careV == null ? 3 : payload.careV,
        left: [],
      };
      localStorage.setItem(payload.tripKey, JSON.stringify(trip));
      localStorage.setItem(payload.careKey, JSON.stringify(care));
      localStorage.setItem(payload.tripKey + "-nolegacy", "1");
    },
    Object.assign({ tripKey: game.tripKey, careKey: game.careKey }, spec)
  );
}

async function reloadGame(page, origin, game) {
  await page.goto(origin + game.gamePath, { waitUntil: "domcontentloaded", timeout: 20000 });
  await waitAfterInit(page, game.extraWait);
  await closeIfShown(page, "mapMask", "#mapClose");
}

async function hubMenuOpen(page) {
  return page.evaluate(() => {
    const panel = document.getElementById("menu-panel");
    const toggle = document.getElementById("menu-toggle");
    return !!(
      panel &&
      panel.classList.contains("open") &&
      toggle &&
      toggle.getAttribute("aria-expanded") === "true"
    );
  });
}

async function waitHubActive(page) {
  await page.waitForSelector("#menu-toggle", { state: "visible", timeout: STEP_MS });
  await page.waitForTimeout(INIT_WAIT_MS);
  await page.waitForFunction(
    () => {
      const toggle = document.getElementById("menu-toggle");
      const cur = document.getElementById("menu-current");
      const status = document.getElementById("menu-status");
      if (!toggle) return false;
      const curText = cur ? String(cur.textContent || "") : "";
      const st = status ? String(status.textContent || "") : "";
      if (!curText || curText.indexOf("—") >= 0) return false;
      if (st.indexOf("載入中") >= 0) return false;
      return true;
    },
    null,
    { timeout: 15000 }
  );
}

async function openHubMenuByTouch(page, linkSel) {
  await page.waitForSelector("#menu-toggle", { state: "visible", timeout: STEP_MS });
  if (!(await hubMenuOpen(page))) await tapSel(page, "#menu-toggle");
  try {
    await page.waitForSelector("#menu-panel.open", { timeout: STEP_MS });
    await page.locator(linkSel).first().waitFor({ state: "visible", timeout: 3500 });
  } catch (e) {
    if (!(await hubMenuOpen(page))) await tapSel(page, "#menu-toggle");
    await page.waitForSelector("#menu-panel.open", { timeout: STEP_MS });
    await page.locator(linkSel).first().waitFor({ state: "visible", timeout: STEP_MS });
  }
  const expanded = await page.locator("#menu-toggle").first().getAttribute("aria-expanded");
  if (expanded !== "true") throw new Error("hub menu toggle not active after touch");
  await page.locator(linkSel).first().scrollIntoViewIfNeeded();
}

async function enterFromHub(page, origin, game, results, prefix) {
  await page.goto(origin + game.hub, { waitUntil: "domcontentloaded", timeout: 20000 });
  const href = await page.locator('a.menu-item[href="' + game.href + '"]').first().getAttribute("href");
  if (href === game.href) passCheck(results, prefix + "-stable-hub-link", href);
  else failCheck(results, prefix + "-stable-hub-link", href);
  const linkSel = 'a.menu-item[href="' + game.href + '"]';
  await waitHubActive(page);
  await openHubMenuByTouch(page, linkSel);
  const other = {};
  game.otherKeys.forEach((k) => {
    other[k] = JSON.stringify({ sentinel: game.id + "-keep", k });
  });
  await page.evaluate((map) => {
    Object.keys(map).forEach((k) => localStorage.setItem(k, map[k]));
  }, other);
  if (!(await hubMenuOpen(page))) await openHubMenuByTouch(page, linkSel);
  await page.locator(linkSel).first().waitFor({ state: "visible", timeout: STEP_MS });
  let entered = false;
  for (let attempt = 0; attempt < 2 && !entered; attempt++) {
    if (attempt > 0) {
      if (String(page.url()).indexOf(game.gamePath.split("?")[0]) >= 0) {
        entered = true;
        break;
      }
      await openHubMenuByTouch(page, linkSel);
    }
    const nav = page
      .waitForURL((url) => String(url).indexOf(game.gamePath.split("?")[0]) >= 0, {
        timeout: 20000,
        waitUntil: "domcontentloaded",
      })
      .then(() => true)
      .catch(() => false);
    await page.locator(linkSel).first().tap();
    entered = await nav;
  }
  if (!entered) throw new Error("hub tap did not enter " + game.gamePath);
  await waitAfterInit(page, game.extraWait);
  await closeIfShown(page, "mapMask", "#mapClose");
  const snap = await snapshot(page, game);
  if (String(snap.href).indexOf(game.gamePath.split("?")[0]) >= 0) {
    passCheck(results, prefix + "-hub-tap-enters-game", snap.href);
  } else {
    failCheck(results, prefix + "-hub-tap-enters-game", snap.href);
  }
  if (snap.badge === game.version) passCheck(results, prefix + "-version", snap.badge);
  else failCheck(results, prefix + "-version", snap.badge);
  if (snap.hour >= 9 && snap.hour < 22) passCheck(results, prefix + "-clock-daytime", { hour: snap.hour, now: snap.now });
  else failCheck(results, prefix + "-clock-daytime", { hour: snap.hour, now: snap.now });
  return snap;
}

async function openRegion(page) {
  await closeCareHouse(page);
  await closeIfShown(page, "mapMask", "#mapClose");
  await tapSel(page, "#travelBtn");
  await page.waitForFunction(
    () => {
      const el = document.getElementById("mapMask");
      return !!(el && el.classList.contains("show"));
    },
    null,
    { timeout: STEP_MS }
  );
}

async function parentDialogOpen(page) {
  return page.evaluate(() => {
    const el = document.getElementById("reset37Mask");
    return !!(el && el.classList.contains("show"));
  });
}

async function backToParentHome(page) {
  const energyOpen = await page.evaluate(() => {
    const panel = document.getElementById("parentEnergyPanel");
    return !!(panel && !panel.hidden);
  });
  if (energyOpen) {
    await tapSel(page, "#parentEnergyBack");
    await page.waitForTimeout(80);
  }
  const foodOpen = await page.evaluate(() => {
    const panel = document.getElementById("parentFood41");
    return !!(panel && !panel.hidden);
  });
  if (foodOpen) {
    await tapSel(page, "#parentFood41Back");
    await page.waitForTimeout(80);
  }
}

async function openMapParentSettings(page) {
  if (await parentDialogOpen(page)) {
    await backToParentHome(page);
    await tapSel(page, "#reset37Cancel").catch(() => {});
    await page.waitForTimeout(80);
  }
  await openRegion(page);
  await page.waitForSelector("#reset37Open", { state: "visible", timeout: STEP_MS });
  await tapSel(page, "#reset37Open");
  await page.waitForFunction(
    () => {
      const el = document.getElementById("reset37Mask");
      return !!(el && el.classList.contains("show"));
    },
    null,
    { timeout: STEP_MS }
  );
}

async function openParentSettings(page) {
  if (await parentDialogOpen(page)) {
    await backToParentHome(page);
    return;
  }
  await openCareHouse(page);
  await page.waitForSelector("#careModal .careTop #careParentBtn", { state: "visible", timeout: STEP_MS });
  await tapSel(page, "#careModal .careTop #careParentBtn");
  await page.waitForFunction(
    () => {
      const el = document.getElementById("reset37Mask");
      return !!(el && el.classList.contains("show"));
    },
    null,
    { timeout: STEP_MS }
  );
}

async function closeParentSettings(page) {
  const open = await page.evaluate(() => {
    const el = document.getElementById("reset37Mask");
    return !!(el && el.classList.contains("show"));
  });
  if (!open) return;
  await backToParentHome(page);
  await tapSel(page, "#reset37Cancel").catch(() => {});
  await page.waitForTimeout(80);
}

async function openEnergyPanel(page, results, prefix) {
  const already = await page.evaluate(() => {
    const panel = document.getElementById("parentEnergyPanel");
    return !!(panel && !panel.hidden);
  });
  if (already) return;
  await openParentSettings(page);
  await page.waitForSelector("#reset37Energy", { state: "visible", timeout: STEP_MS });
  await tapSel(page, "#reset37Energy");
  await page.waitForSelector("#parentEnergyPanel", { state: "visible", timeout: STEP_MS });
  if (results && prefix) await assertFormOpen(page, results, prefix, "energy");
}

async function openFoodPanel(page, results, prefix) {
  const already = await page.evaluate(() => {
    const panel = document.getElementById("parentFood41");
    return !!(panel && !panel.hidden);
  });
  if (already) return;
  await openParentSettings(page);
  await page.waitForSelector("#reset37Food", { state: "visible", timeout: STEP_MS });
  await tapSel(page, "#reset37Food");
  await page.waitForSelector("#parentFood41", { state: "visible", timeout: STEP_MS });
  if (results && prefix) {
    const setup = await page.evaluate(() => {
      const wrap = document.getElementById("parentFood41Pw2Wrap");
      return !!(wrap && !wrap.hidden);
    });
    await assertFormOpen(page, results, prefix, setup ? "food-setup" : "food");
  }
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

async function waitEnergyIdle(page) {
  await page.waitForFunction(
    () => {
      const btn = document.getElementById("parentEnergyGo");
      return !btn || !btn.disabled;
    },
    null,
    { timeout: STEP_MS }
  );
}

async function setupPasswordViaFood(page, results, prefix) {
  await openFoodPanel(page, results, prefix);
  await fillSel(page, "#parentFood41Pw", PARENT_PW);
  await fillSel(page, "#parentFood41Pw2", PARENT_PW);
  await tapSel(page, "#parentFood41Go");
  await waitFoodIdle(page);
  await page.waitForTimeout(120);
}

async function addFood(page, qty, results, prefix) {
  const foodOpen = await page.evaluate(() => {
    const panel = document.getElementById("parentFood41");
    return !!(panel && !panel.hidden);
  });
  if (!foodOpen) await openFoodPanel(page, results, prefix);
  await fillSel(page, "#parentFood41Qty", String(qty));
  await fillSel(page, "#parentFood41Pw", PARENT_PW);
  await tapSel(page, "#parentFood41Go");
  await waitFoodIdle(page);
  await page.waitForTimeout(120);
}

async function setEnergyQty(page, qty) {
  await fillSel(page, "#parentEnergyQty", String(qty));
  await page.waitForTimeout(80);
}

async function setEnergyChecks(page, ids) {
  const want = {};
  (ids || []).forEach((id) => {
    want[id | 0] = true;
  });
  const boxes = page.locator("#parentEnergyPanel [data-energy-pet]");
  const n = await boxes.count();
  for (let i = 0; i < n; i++) {
    const box = boxes.nth(i);
    const id = Number(await box.getAttribute("data-energy-pet"));
    const checked = await box.isChecked();
    const should = !!want[id];
    if (checked !== should) await box.tap();
  }
  await page.waitForTimeout(80);
}

async function submitEnergy(page, password) {
  await fillSel(page, "#parentEnergyPw", password);
  await tapSel(page, "#parentEnergyGo");
  await waitEnergyIdle(page);
  await page.waitForTimeout(120);
}

async function callDeduct(page, ids, amount, password) {
  return page.evaluate(
    async (payload) => {
      if (!window.Care || typeof window.Care.parentDeductEnergy !== "function") {
        return { missing: true };
      }
      try {
        const res = await window.Care.parentDeductEnergy(payload.ids, payload.amount, payload.password);
        return res || { empty: true };
      } catch (e) {
        return { thrown: String(e && e.message ? e.message : e) };
      }
    },
    { ids, amount, password }
  );
}

async function layoutBox(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!el) return { missing: true, vw, vh };
    const r = el.getBoundingClientRect();
    return {
      vw,
      vh,
      x: r.x,
      y: r.y,
      w: r.width,
      h: r.height,
      right: r.right,
      bottom: r.bottom,
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    };
  }, sel);
}

function layoutOk(box) {
  if (!box || box.missing) return false;
  if (box.right > box.vw + 2) return false;
  if (box.w < 80 || box.h < 80) return false;
  if (box.scrollW > box.clientW + 2) return false;
  return true;
}

function vitalsUnchanged(before, after, pet) {
  const a = petRec(before, pet);
  const b = petRec(after, pet);
  return !!(a && b && near(a.energy, b.energy) && near(a.hp, b.hp) && a.badge === b.badge && a.alive === b.alive);
}

function hpUnchanged(before, after, pet) {
  const a = petRec(before, pet);
  const b = petRec(after, pet);
  return !!(a && b && near(a.hp, b.hp));
}

function otherUntouched(snap, game) {
  const cross = {};
  let ok = true;
  game.otherKeys.forEach((k) => {
    const want = JSON.stringify({ sentinel: game.id + "-keep", k });
    cross[k] = snap.other[k];
    if (String(snap.other[k] || "") !== want) ok = false;
  });
  return { ok, cross };
}

function extraKeys(keys, baseline, game) {
  const seen = {};
  (baseline || []).forEach((k) => {
    seen[k] = true;
  });
  seen[PARENT_KEY] = true;
  ((game && game.knownKeys) || []).forEach((k) => {
    seen[k] = true;
  });
  return (keys || []).filter((k) => !seen[k]);
}

function gameHtmlHasConfirm(game) {
  try {
    const html = fs.readFileSync(path.join(__dirname, "..", game.htmlRel), "utf8");
    return html.indexOf("確認扣減") >= 0;
  } catch (e) {
    return false;
  }
}

async function runGame(page, origin, outDir, results, game) {
  const prefix = game.id;
  const cons = [];
  attachConsole(page, cons);

  let snap = await enterFromHub(page, origin, game, results, prefix);
  const baselineKeys = (snap.keys || []).slice();
  if ((snap.team || []).length === 0) passCheck(results, prefix + "-fresh-empty-team", snap.team);
  else failCheck(results, prefix + "-fresh-empty-team", snap.team);

  await openCareHouse(page);
  const emptyCare = await careViewState(page);
  await shot(page, outDir, prefix + "-care-house-empty-land.jpg", results);
  if (emptyCare.open && emptyCare.cards === 0 && emptyCare.teamLine.indexOf("0 / 3") >= 0) {
    passCheck(results, prefix + "-empty-care-house", emptyCare);
  } else {
    failCheck(results, prefix + "-empty-care-house", emptyCare);
  }
  const entryLand = await careParentEntry(page);
  if (careParentEntryOk(entryLand)) passCheck(results, prefix + "-care-parent-entry", entryLand);
  else failCheck(results, prefix + "-care-parent-entry", entryLand);

  await tapSel(page, "#careModal .careTop #careParentBtn");
  await page.waitForFunction(
    () => {
      const el = document.getElementById("reset37Mask");
      return !!(el && el.classList.contains("show"));
    },
    null,
    { timeout: STEP_MS }
  );
  let surface = await parentSurface(page);
  await shot(page, outDir, prefix + "-care-parent-home-land.jpg", results);
  const careHomeOk =
    surface.maskShow &&
    surface.careOpen &&
    surface.foodBtn &&
    surface.energyBtn &&
    surface.foodText === "添加糧食" &&
    surface.energyText === "扣減能量" &&
    !surface.goBtn &&
    !surface.bak &&
    !surface.exportBtn &&
    !surface.importBtn &&
    surface.maskZ > surface.careZ &&
    surface.foodHitInside;
  if (careHomeOk) passCheck(results, prefix + "-care-parent-food-energy-only", surface);
  else failCheck(results, prefix + "-care-parent-food-energy-only", surface);
  if (surface.goBtn) {
    await tapSel(page, "#reset37Go").catch(() => {});
    await page.waitForTimeout(80);
    surface = await parentSurface(page);
  }
  if (!surface.goBtn && String(surface.title || "").indexOf("確認重設") < 0 && String(surface.title || "").indexOf("最後確認") < 0) {
    passCheck(results, prefix + "-care-parent-no-reset", surface.title);
  } else {
    failCheck(results, prefix + "-care-parent-no-reset", surface);
  }
  await closeParentSettings(page);
  await closeCareHouse(page);

  await openMapParentSettings(page);
  surface = await parentSurface(page);
  await shot(page, outDir, prefix + "-map-parent-home-land.jpg", results);
  const mapHomeOk =
    surface.maskShow &&
    !surface.careOpen &&
    surface.goBtn &&
    surface.goText.indexOf("重設") >= 0 &&
    (surface.bak || surface.exportBtn) &&
    !surface.foodBtn &&
    !surface.energyBtn &&
    !surface.foodPanel &&
    !surface.energyPanel;
  if (mapHomeOk) passCheck(results, prefix + "-map-parent-reset-backup-only", surface);
  else failCheck(results, prefix + "-map-parent-reset-backup-only", surface);
  if (surface.foodBtn) await tapSel(page, "#reset37Food").catch(() => {});
  if (surface.energyBtn) await tapSel(page, "#reset37Energy").catch(() => {});
  await page.waitForTimeout(80);
  surface = await parentSurface(page);
  if (!surface.foodPanel && !surface.energyPanel) passCheck(results, prefix + "-map-cannot-open-food-energy", surface);
  else failCheck(results, prefix + "-map-cannot-open-food-energy", surface);
  await closeParentSettings(page);
  await closeIfShown(page, "mapMask", "#mapClose");

  await openParentSettings(page);
  snap = await snapshot(page, game);
  await shot(page, outDir, prefix + "-parent-settings-land.jpg", results);
  if (snap.foodBtnText === "添加糧食" && snap.energyBtnText === "扣減能量") {
    passCheck(results, prefix + "-parent-buttons", { food: snap.foodBtnText, energy: snap.energyBtnText });
  } else {
    failCheck(results, prefix + "-parent-buttons", { food: snap.foodBtnText, energy: snap.energyBtnText });
  }
  await openEnergyPanel(page, results, prefix);
  snap = await snapshot(page, game);
  await shot(page, outDir, prefix + "-empty-roster-land.jpg", results);
  const emptyIds = ["parentEnergyPanel", "parentEnergyQty", "parentEnergyPw", "parentEnergyGo", "parentEnergyBack", "parentEnergyStatus", "parentEnergyPreview"];
  const missingUi = await page.evaluate((ids) => ids.filter((id) => !document.getElementById(id)), emptyIds);
  if (!missingUi.length) passCheck(results, prefix + "-energy-ui-ids", true);
  else failCheck(results, prefix + "-energy-ui-ids", missingUi);
  if ((snap.boxes || []).length === 0) passCheck(results, prefix + "-empty-roster-no-boxes", snap.boxes);
  else failCheck(results, prefix + "-empty-roster-no-boxes", snap.boxes);
  if (!snap.panelHidden) passCheck(results, prefix + "-empty-panel-visible", { panelHidden: snap.panelHidden, preview: snap.preview });
  else failCheck(results, prefix + "-empty-panel-visible", { panelHidden: snap.panelHidden });
  const wantConfirm = gameHtmlHasConfirm(game);
  if (wantConfirm) {
    if (snap.goText === "確認扣減") passCheck(results, prefix + "-confirm-deduct-label", snap.goText);
    else failCheck(results, prefix + "-confirm-deduct-label", snap.goText);
  }

  const beforeEmpty = await snapshot(page, game);
  await setEnergyQty(page, 20);
  await submitEnergy(page, PARENT_PW);
  snap = await snapshot(page, game);
  if (snap.needsSetup && snap.food === beforeEmpty.food) {
    passCheck(results, prefix + "-pre-setup-ui-no-deduct", { needsSetup: snap.needsSetup, status: snap.status, food: snap.food });
  } else {
    failCheck(results, prefix + "-pre-setup-ui-no-deduct", { needsSetup: snap.needsSetup, status: snap.status, food: snap.food });
  }
  const emptyApi = await callDeduct(page, [], 20, PARENT_PW);
  snap = await snapshot(page, game);
  if (emptyApi && emptyApi.ok === false && snap.food === beforeEmpty.food) {
    passCheck(results, prefix + "-pre-setup-api-rejected", emptyApi);
  } else {
    failCheck(results, prefix + "-pre-setup-api-rejected", emptyApi);
  }
  await closeParentSettings(page);

  const map = await pickPets(page);
  if (map.pets.length < 4) {
    failCheck(results, prefix + "-enough-pets", map);
    return;
  }
  const team = map.pets.slice(0, 3);
  if (map.hasZero && team.indexOf(0) < 0) team[2] = 0;
  const bench = map.pets.filter((p) => team.indexOf(p) < 0)[0];
  const ownedIds = team.concat([bench]).map((p) => map.byPet[p]);
  const seedPets = {};
  seedPets[team[0]] = { energy: 80, hp: 70, badge: "" };
  seedPets[team[1]] = { energy: 55, hp: 66, badge: "sticker" };
  seedPets[team[2]] = { energy: 15, hp: 62, badge: "" };
  seedPets[bench] = { energy: 44, hp: 41, badge: "balloon" };

  const frozenNow = await page.evaluate(() => Date.now());
  await seedFixture(page, game, {
    team,
    ownedIds,
    pets: seedPets,
    food: 9,
    lastTick: frozenNow,
    careV: 2,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  const marksBefore = (snap.marks || []).slice();
  if (sameTeam(snap.team, team) && petRec(snap, bench) && petRec(snap, bench).alive) {
    passCheck(results, prefix + "-v2-three-plus-bench", { team: snap.team, bench, careV: snap.careV });
  } else {
    failCheck(results, prefix + "-v2-three-plus-bench", { team: snap.team, expect: team, bench: petRec(snap, bench), careV: snap.careV });
  }
  if (map.hasZero && team.indexOf(0) >= 0) passCheck(results, prefix + "-team-includes-zero", team);
  else if (!map.hasZero) passCheck(results, prefix + "-team-includes-zero", { skipped: true, pets: map.pets.slice(0, 6) });
  else failCheck(results, prefix + "-team-includes-zero", team);

  await openCareHouse(page);
  const fullCare = await careViewState(page);
  if (fullCare.open && fullCare.cards === 3 && fullCare.teamLine.indexOf("3 / 3") >= 0) {
    passCheck(results, prefix + "-full-care-house-three", fullCare);
  } else {
    failCheck(results, prefix + "-full-care-house-three", fullCare);
  }
  await closeCareHouse(page);

  await openEnergyPanel(page, results, prefix);
  snap = await snapshot(page, game);
  await shot(page, outDir, prefix + "-energy-panel-land.jpg", results);
  const boxIds = (snap.boxes || []).map((b) => b.id | 0).sort((a, b) => a - b);
  const teamSorted = team.slice().sort((a, b) => a - b);
  const boxesMatch =
    boxIds.length === 3 &&
    boxIds.every((id, i) => id === teamSorted[i]) &&
    (snap.boxes || []).every((b) => Number.isFinite(b.id) && String(b.id) === String(b.id | 0));
  if (boxesMatch && boxIds.indexOf(bench) < 0) passCheck(results, prefix + "-checkboxes-current-team", { boxIds, team, bench });
  else failCheck(results, prefix + "-checkboxes-current-team", { boxIds, team, bench, boxes: snap.boxes });
  if (wantConfirm) {
    if (snap.goText === "確認扣減") passCheck(results, prefix + "-confirm-deduct-label-roster", snap.goText);
    else failCheck(results, prefix + "-confirm-deduct-label-roster", snap.goText);
  }
  if (team.indexOf(0) >= 0) {
    const zeroBox = (snap.boxes || []).filter((b) => b.id === 0);
    if (zeroBox.length === 1) passCheck(results, prefix + "-checkbox-pet-zero", zeroBox);
    else failCheck(results, prefix + "-checkbox-pet-zero", snap.boxes);
  }

  const beforeSetup = await snapshot(page, game);
  await setEnergyChecks(page, team);
  await setEnergyQty(page, 20);
  await submitEnergy(page, PARENT_PW);
  snap = await snapshot(page, game);
  const setupBlocked =
    team.every((p) => vitalsUnchanged(beforeSetup, snap, p)) &&
    vitalsUnchanged(beforeSetup, snap, bench) &&
    snap.food === beforeSetup.food;
  if (setupBlocked) passCheck(results, prefix + "-pre-setup-roster-no-deduct", { status: snap.status, needsSetup: snap.needsSetup });
  else failCheck(results, prefix + "-pre-setup-roster-no-deduct", { before: beforeSetup.pets, after: snap.pets, status: snap.status });
  await closeParentSettings(page);

  await setupPasswordViaFood(page, results, prefix);
  snap = await snapshot(page, game);
  if (!snap.needsSetup && snap.parentKey && snap.food === 9) {
    passCheck(results, prefix + "-setup-via-add-food", { food: snap.food, needsSetup: snap.needsSetup });
  } else {
    failCheck(results, prefix + "-setup-via-add-food", { food: snap.food, needsSetup: snap.needsSetup, parentKey: !!snap.parentKey });
  }
  await addFood(page, 5, results, prefix);
  snap = await snapshot(page, game);
  if (snap.food === 14) passCheck(results, prefix + "-add-food-preserved", snap.food);
  else failCheck(results, prefix + "-add-food-preserved", snap.food);
  await closeParentSettings(page);
  const foodCare = await careViewState(page);
  if (foodCare.open && foodCare.foodText.indexOf("14") >= 0) {
    passCheck(results, prefix + "-care-view-refresh-food", foodCare);
  } else {
    failCheck(results, prefix + "-care-view-refresh-food", foodCare);
  }
  await closeCareHouse(page);

  await openEnergyPanel(page, results, prefix);
  const preview0 = (await snapshot(page, game)).preview;
  await setEnergyChecks(page, [team[0]]);
  await setEnergyQty(page, 20);
  const preview1 = (await snapshot(page, game)).preview;
  await setEnergyChecks(page, team);
  await setEnergyQty(page, 7);
  const preview2 = (await snapshot(page, game)).preview;
  await shot(page, outDir, prefix + "-preview-land.jpg", results);
  if (preview1 && preview2 && preview1 !== preview2) {
    passCheck(results, prefix + "-preview-live", { preview0, preview1, preview2 });
  } else {
    failCheck(results, prefix + "-preview-live", { preview0, preview1, preview2 });
  }

  const beforeCancel = await snapshot(page, game);
  await setEnergyChecks(page, team);
  await setEnergyQty(page, 20);
  await fillSel(page, "#parentEnergyPw", PARENT_PW);
  await tapSel(page, "#parentEnergyBack");
  await page.waitForTimeout(120);
  snap = await snapshot(page, game);
  const cancelOk =
    team.every((p) => vitalsUnchanged(beforeCancel, snap, p)) &&
    vitalsUnchanged(beforeCancel, snap, bench) &&
    snap.food === beforeCancel.food;
  if (cancelOk) passCheck(results, prefix + "-cancel-unchanged", true);
  else failCheck(results, prefix + "-cancel-unchanged", { before: beforeCancel.pets, after: snap.pets });

  await openEnergyPanel(page, results, prefix);
  const beforeWrong = await snapshot(page, game);
  await setEnergyChecks(page, team);
  await setEnergyQty(page, 20);
  await submitEnergy(page, "wrong-pass");
  snap = await snapshot(page, game);
  const wrongOk =
    team.every((p) => vitalsUnchanged(beforeWrong, snap, p)) &&
    vitalsUnchanged(beforeWrong, snap, bench) &&
    snap.food === beforeWrong.food;
  if (wrongOk) passCheck(results, prefix + "-wrong-password-ui", snap.status);
  else failCheck(results, prefix + "-wrong-password-ui", { before: beforeWrong.pets, after: snap.pets, status: snap.status });
  const wrongApi = await callDeduct(page, team.slice(), 20, "wrong-pass");
  snap = await snapshot(page, game);
  if (wrongApi && wrongApi.ok === false && team.every((p) => vitalsUnchanged(beforeWrong, snap, p))) {
    passCheck(results, prefix + "-wrong-password-api", wrongApi);
  } else {
    failCheck(results, prefix + "-wrong-password-api", { wrongApi, pets: snap.pets });
  }

  const beforeSingle = await snapshot(page, game);
  await setEnergyChecks(page, [team[0]]);
  await setEnergyQty(page, 20);
  await submitEnergy(page, PARENT_PW);
  snap = await snapshot(page, game);
  const singleRec = petRec(snap, team[0]);
  const singleBefore = petRec(beforeSingle, team[0]);
  if (
    singleRec &&
    singleBefore &&
    near(singleRec.energy, singleBefore.energy - 20) &&
    near(singleRec.hp, singleBefore.hp) &&
    vitalsUnchanged(beforeSingle, snap, team[1]) &&
    vitalsUnchanged(beforeSingle, snap, team[2]) &&
    vitalsUnchanged(beforeSingle, snap, bench) &&
    snap.food === beforeSingle.food
  ) {
    passCheck(results, prefix + "-single-minus-20", { singleRec, food: snap.food });
  } else {
    failCheck(results, prefix + "-single-minus-20", { singleRec, singleBefore, pets: snap.pets, food: snap.food });
  }
  if (wantConfirm) {
    const receiptText = String(snap.status || snap.preview || snap.receipt || "");
    const receiptOk =
      receiptText.indexOf("80") >= 0 &&
      receiptText.indexOf("60") >= 0 &&
      receiptText.indexOf("→") >= 0 &&
      receiptText.indexOf("HP") >= 0 &&
      receiptText.indexOf("不變") >= 0;
    if (receiptOk) passCheck(results, prefix + "-deduct-receipt", { status: snap.status, preview: snap.preview, receipt: snap.receipt });
    else failCheck(results, prefix + "-deduct-receipt", { status: snap.status, preview: snap.preview, receipt: snap.receipt });
    const stillChecked = (snap.boxes || []).filter((b) => b.checked);
    if (!stillChecked.length) passCheck(results, prefix + "-deselect-after-deduct", snap.boxes);
    else failCheck(results, prefix + "-deselect-after-deduct", snap.boxes);
  }

  await closeParentSettings(page);
  const energyCare = await careViewState(page);
  const energyShown = (energyCare.metas || []).some((t) => t.indexOf("能量 60") >= 0);
  if (energyCare.open && energyShown) passCheck(results, prefix + "-care-view-refresh-energy", energyCare);
  else failCheck(results, prefix + "-care-view-refresh-energy", energyCare);
  await closeCareHouse(page);
  await openEnergyPanel(page, results, prefix);
  const beforeAll = await snapshot(page, game);
  await setEnergyChecks(page, team);
  await setEnergyQty(page, 20);
  await submitEnergy(page, PARENT_PW);
  snap = await snapshot(page, game);
  const allOk = team.every((p) => {
    const a = petRec(beforeAll, p);
    const b = petRec(snap, p);
    return a && b && near(b.energy, Math.max(0, a.energy - 20)) && near(b.hp, a.hp);
  });
  if (allOk && vitalsUnchanged(beforeAll, snap, bench) && snap.food === beforeAll.food) {
    passCheck(results, prefix + "-all-selected-minus-20", { pets: snap.pets, food: snap.food });
  } else {
    failCheck(results, prefix + "-all-selected-minus-20", { before: beforeAll.pets, after: snap.pets, food: snap.food });
  }
  const capped = petRec(snap, team[2]);
  if (capped && near(capped.energy, 0) && hpUnchanged(beforeAll, snap, team[2])) {
    passCheck(results, prefix + "-cap-zero-no-hp-loss", capped);
  } else {
    failCheck(results, prefix + "-cap-zero-no-hp-loss", { capped, before: petRec(beforeAll, team[2]) });
  }

  const beforeRepeat = await snapshot(page, game);
  await setEnergyChecks(page, [team[0]]);
  await setEnergyQty(page, 5);
  await fillSel(page, "#parentEnergyPw", PARENT_PW);
  await tapSel(page, "#parentEnergyGo");
  await tapSel(page, "#parentEnergyGo").catch(() => {});
  await waitEnergyIdle(page);
  await page.waitForTimeout(160);
  snap = await snapshot(page, game);
  const repeatRec = petRec(snap, team[0]);
  const repeatBefore = petRec(beforeRepeat, team[0]);
  if (repeatRec && repeatBefore && near(repeatRec.energy, Math.max(0, repeatBefore.energy - 5)) && near(repeatRec.hp, repeatBefore.hp)) {
    passCheck(results, prefix + "-repeated-activation-once", { repeatRec, repeatBefore });
  } else {
    failCheck(results, prefix + "-repeated-activation-once", { repeatRec, repeatBefore, status: snap.status });
  }

  await closeParentSettings(page);
  await closeCareHouse(page);
  await openEnergyPanel(page, results, prefix);
  const beforeSecond = await snapshot(page, game);
  await setEnergyChecks(page, [team[1]]);
  await setEnergyQty(page, 5);
  await submitEnergy(page, PARENT_PW);
  snap = await snapshot(page, game);
  const secondRec = petRec(snap, team[1]);
  const secondBefore = petRec(beforeSecond, team[1]);
  if (secondRec && secondBefore && near(secondRec.energy, Math.max(0, secondBefore.energy - 5))) {
    passCheck(results, prefix + "-repeat-open-deduct-again", secondRec);
  } else {
    failCheck(results, prefix + "-repeat-open-deduct-again", { secondRec, secondBefore });
  }

  const apiBefore = await snapshot(page, game);
  const badAmount = await callDeduct(page, [team[0]], 0, PARENT_PW);
  const overAmount = await callDeduct(page, [team[0]], 101, PARENT_PW);
  const fracAmount = await callDeduct(page, [team[0]], 1.5, PARENT_PW);
  const benchApi = await callDeduct(page, [bench], 10, PARENT_PW);
  const dupApi = await callDeduct(page, [team[0], team[0]], 10, PARENT_PW);
  const notArray = await callDeduct(page, team[0], 10, PARENT_PW);
  snap = await snapshot(page, game);
  const rejectsOk =
    [badAmount, overAmount, fracAmount, benchApi, dupApi, notArray].every((r) => r && r.ok === false) &&
    vitalsUnchanged(apiBefore, snap, team[0]) &&
    vitalsUnchanged(apiBefore, snap, bench);
  if (rejectsOk) passCheck(results, prefix + "-api-rejects-invalid", { badAmount, overAmount, fracAmount, benchApi, dupApi, notArray });
  else failCheck(results, prefix + "-api-rejects-invalid", { badAmount, overAmount, fracAmount, benchApi, dupApi, notArray, pets: snap.pets });

  if (team.indexOf(0) >= 0) {
    const zeroBefore = await snapshot(page, game);
    const zeroApi = await callDeduct(page, [0], 1, PARENT_PW);
    snap = await snapshot(page, game);
    const z0 = petRec(zeroBefore, 0);
    const z1 = petRec(snap, 0);
    if (zeroApi && zeroApi.ok === true && z0 && z1 && near(z1.energy, Math.max(0, z0.energy - 1)) && near(z1.hp, z0.hp)) {
      passCheck(results, prefix + "-api-pet-zero", { zeroApi, z1 });
    } else {
      failCheck(results, prefix + "-api-pet-zero", { zeroApi, z0, z1 });
    }
  }

  const missPw = await callDeduct(page, [team[0]], 1, "");
  snap = await snapshot(page, game);
  if (missPw && missPw.ok === false) passCheck(results, prefix + "-api-password-required", missPw);
  else failCheck(results, prefix + "-api-password-required", missPw);

  await closeParentSettings(page);
  const beforeReload = await snapshot(page, game);
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  const reloadOk =
    team.concat([bench]).every((p) => vitalsUnchanged(beforeReload, snap, p)) &&
    snap.food === beforeReload.food &&
    sameTeam(snap.team, beforeReload.team);
  if (reloadOk) passCheck(results, prefix + "-reload-keeps-energy", { pets: snap.pets, food: snap.food, team: snap.team });
  else failCheck(results, prefix + "-reload-keeps-energy", { before: beforeReload.pets, after: snap.pets, food: snap.food });

  const marksAfter = snap.marks || [];
  let marksOk = marksBefore.length === marksAfter.length;
  for (let i = 0; i < marksBefore.length && marksOk; i++) {
    if ((marksBefore[i] | 0) !== (marksAfter[i] | 0)) marksOk = false;
  }
  if (marksOk) passCheck(results, prefix + "-cards-untouched", { n: marksAfter.length });
  else failCheck(results, prefix + "-cards-untouched", { marksBefore: marksBefore.filter((m) => m).length, marksAfter: marksAfter.filter((m) => m).length });

  const hungerPet = team[2];
  const hungerBefore = petRec(snap, hungerPet);
  if (page.clock && typeof page.clock.setFixedTime === "function") {
    await page.clock.setFixedTime(new Date(FIXED_DAY.getTime() + 2 * HOUR));
  } else {
    await page.evaluate((ms) => {
      Date.now = function () {
        return ms;
      };
    }, FIXED_DAY.getTime() + 2 * HOUR);
  }
  await page.evaluate(() => {
    if (window.Care && typeof window.Care.tick === "function") window.Care.tick();
  });
  snap = await snapshot(page, game);
  const hungerAfter = petRec(snap, hungerPet);
  const benchAfterHunger = petRec(snap, bench);
  const expectHp = hungerBefore ? Math.max(0, hungerBefore.hp - (2 * 100) / HP_H) : null;
  if (
    hungerBefore &&
    hungerAfter &&
    near(hungerBefore.energy, 0) &&
    near(hungerAfter.energy, 0) &&
    hungerAfter.hp < hungerBefore.hp - 1 &&
    (expectHp == null || near(hungerAfter.hp, expectHp, 1.2))
  ) {
    passCheck(results, prefix + "-future-hunger-after-zero", { hungerBefore, hungerAfter, expectHp });
  } else {
    failCheck(results, prefix + "-future-hunger-after-zero", { hungerBefore, hungerAfter, expectHp });
  }
  if (benchAfterHunger && near(benchAfterHunger.energy, 44) && near(benchAfterHunger.hp, 41)) {
    passCheck(results, prefix + "-bench-frozen-after-tick", benchAfterHunger);
  } else {
    failCheck(results, prefix + "-bench-frozen-after-tick", benchAfterHunger);
  }

  if (page.clock && typeof page.clock.setFixedTime === "function") {
    await page.clock.setFixedTime(FIXED_DAY);
  }
  await openEnergyPanel(page, results, prefix);
  const landBox = await layoutBox(page, "#reset37Sheet");
  const landPanel = await layoutBox(page, "#parentEnergyPanel");
  await shot(page, outDir, prefix + "-energy-layout-land.jpg", results);
  if (layoutOk(landBox) && !landPanel.missing) passCheck(results, prefix + "-layout-land", { landBox, landPanel });
  else failCheck(results, prefix + "-layout-land", { landBox, landPanel });
  await page.setViewportSize(IPAD_PORT);
  await page.waitForTimeout(280);
  const portBox = await layoutBox(page, "#reset37Sheet");
  const portPanel = await layoutBox(page, "#parentEnergyPanel");
  await shot(page, outDir, prefix + "-energy-layout-portrait.jpg", results);
  if (layoutOk(portBox) && !portPanel.missing) passCheck(results, prefix + "-layout-portrait", { portBox, portPanel });
  else failCheck(results, prefix + "-layout-portrait", { portBox, portPanel });
  await page.setViewportSize(IPAD_LAND);
  await page.waitForTimeout(200);
  await closeParentSettings(page);
  const entryAfterLand = await careParentEntry(page);
  if (careParentEntryOk(entryAfterLand)) passCheck(results, prefix + "-care-parent-entry-land-again", entryAfterLand);
  else failCheck(results, prefix + "-care-parent-entry-land-again", entryAfterLand);
  await page.setViewportSize(IPAD_PORT);
  await page.waitForTimeout(280);
  const entryPort = await careParentEntry(page);
  await shot(page, outDir, prefix + "-care-parent-entry-portrait.jpg", results);
  if (careParentEntryOk(entryPort)) passCheck(results, prefix + "-care-parent-entry-portrait", entryPort);
  else failCheck(results, prefix + "-care-parent-entry-portrait", entryPort);
  await page.setViewportSize(IPAD_LAND);
  await page.waitForTimeout(200);
  await closeCareHouse(page);

  const reteam = [team[0], team[1], bench];
  await seedFixture(page, game, {
    team: reteam,
    ownedIds,
    pets: seedPets,
    food: 14,
    lastTick: frozenNow,
    careV: 3,
  });
  await reloadGame(page, origin, game);
  await openEnergyPanel(page, results, prefix);
  snap = await snapshot(page, game);
  const reBoxIds = (snap.boxes || []).map((b) => b.id | 0).sort((a, b) => a - b);
  const reSorted = reteam.slice().sort((a, b) => a - b);
  const reMatch =
    sameTeam(snap.team, reteam) &&
    reBoxIds.length === 3 &&
    reBoxIds.every((id, i) => id === reSorted[i]) &&
    reBoxIds.indexOf(team[2]) < 0;
  if (reMatch) passCheck(results, prefix + "-recheck-team-roster", { team: snap.team, boxIds: reBoxIds });
  else failCheck(results, prefix + "-recheck-team-roster", { team: snap.team, expect: reteam, boxIds: reBoxIds, boxes: snap.boxes });
  await closeParentSettings(page);

  snap = await snapshot(page, game);
  const cross = otherUntouched(snap, game);
  if (cross.ok) passCheck(results, prefix + "-other-game-untouched", true);
  else failCheck(results, prefix + "-other-game-untouched", cross.cross);
  const extras = extraKeys(snap.keys, baselineKeys.concat([game.tripKey, game.careKey, game.tripKey + "-nolegacy"]), game);
  if (!extras.length) passCheck(results, prefix + "-no-new-data-keys", snap.keys);
  else failCheck(results, prefix + "-no-new-data-keys", extras);
  if (snap.hasDeduct) passCheck(results, prefix + "-api-present", true);
  else failCheck(results, prefix + "-api-present", false);

  if (cons.length) failCheck(results, prefix + "-console", cons.slice(0, 8));
  else passCheck(results, prefix + "-console", { errors: 0, externalDns: (cons.dns || []).slice(0, 4) });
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
    clockHow: "",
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
    results.clockHow = launched.clockHow;
    await fn(launched.page, origin, outDir, results);
  } catch (e) {
    failCheck(results, name + "-exception", clip(e && e.stack ? e.stack : e, 360));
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
        "node tests/parent-energy-flow.cjs --out <folder>",
        "  --workspace <repo>   default: repo root",
        "  --suite karson|alpha|all",
        "Serves workspace on 127.0.0.1. Writes JPEG + JSON into --out.",
      ].join("\n")
    );
    return;
  }

  const workspace = path.resolve(arg("--workspace", path.join(__dirname, "..")));
  const out = path.resolve(arg("--out", path.join(process.env.TEMP || os.tmpdir(), "parent-energy44")));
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
      'node tests/parent-energy-flow.cjs --workspace "' +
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
  const needed = [
    "word-adventure/index.html",
    "alpha-humanities/index.html",
    "Karson_Learn.html",
    "Alpha_Learn.html",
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
    if (suite === "all" || suite === "karson") {
      summary.suites.karson = await runSuite(
        "karson",
        (page, orig, dir, results) => runGame(page, orig, dir, results, GAMES.karson),
        out,
        origin
      );
    }
    if (suite === "all" || suite === "alpha") {
      summary.suites.alpha = await runSuite(
        "alpha",
        (page, orig, dir, results) => runGame(page, orig, dir, results, GAMES.alpha),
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
