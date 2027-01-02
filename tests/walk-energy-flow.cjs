"use strict";

/**
 * Browser QA: walk energy for Karson word-adventure and Alpha humanities.
 * Isolated headless Edge. Fresh TEMP profile. Localhost only. No repo writes.
 * Hub menu taps and visible map taps only. Disposable localStorage fixtures.
 * Clock frozen at daytime. No function injection for move or cost.
 *
 *   set PLAYWRIGHT_MODULE=C:\Users\Yanson\Documents\Codex\2026-12-23\skydive\work\node_modules\playwright
 *   node tests/walk-energy-flow.cjs --out %TEMP%\house44-walk
 *   node tests/walk-energy-flow.cjs --suite karson|alpha|all --out %TEMP%\house44-walk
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
const STEP_MS = 8000;
const WALK_MS = 12000;
const SUITE_MS = 240000;
const JPEG_Q = 42;
const INIT_WAIT_MS = 3000;
const FIXED_DAY = new Date(2026, 5, 1, 10, 0, 0, 0);
const COST = 5;
const TEAM_ENERGY = [80, 55, 20];
const TEAM_HP = [70, 66, 62];
const BENCH_ENERGY = 44;
const BENCH_HP = 41;
const FOOD = 9;

const KARSON_KEYS = [
  "xiaolong-v36",
  "xiaolong-v36-hw",
  "xiaolong-v36-rawbak",
  "xiaolong-v36-care",
  "xiaolong-v36-explore",
  "xiaolong-v36-nolegacy",
  "v36-rare",
  "v36-rare-hw",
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
      window.Care &&
      (!needAlpha || window.AlphaCloze),
    extraWait === "alpha",
    { timeout: 12000 }
  );
  await page.waitForFunction(
    () => {
      const d = window.World && window.World.debug ? window.World.debug() : null;
      return !!(d && d.spots && d.spots.length);
    },
    null,
    { timeout: 8000 }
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

function petRec(snap, pet) {
  return (snap.pets && (snap.pets[pet] || snap.pets[String(pet)])) || null;
}

function near(a, b, eps) {
  return Math.abs(Number(a) - Number(b)) <= (eps == null ? 0.2 : eps);
}

function walkTapsOf(snap) {
  if (!snap || snap.walkTaps == null || snap.walkTaps === "") return 0;
  const n = Number(snap.walkTaps);
  if (!isFinite(n)) return 0;
  return Math.max(0, Math.min(3, n | 0));
}

function teamStats(snap, team) {
  return (team || []).map((id) => {
    const rec = petRec(snap, id) || {};
    return { id, energy: rec.energy, hp: rec.hp };
  });
}

function sameTeamEnergy(snap, team, energies) {
  for (let i = 0; i < team.length; i++) {
    const rec = petRec(snap, team[i]);
    if (!rec || !near(rec.energy, energies[i])) return false;
  }
  return true;
}

function sameHpFood(snap, team, bench) {
  if ((snap.food | 0) !== FOOD) return false;
  for (let i = 0; i < team.length; i++) {
    const rec = petRec(snap, team[i]);
    if (!rec || !near(rec.hp, TEAM_HP[i])) return false;
  }
  const b = petRec(snap, bench);
  return !!(b && near(b.energy, BENCH_ENERGY) && near(b.hp, BENCH_HP));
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
    const pets = {};
    if (care && care.pets && typeof care.pets === "object") {
      Object.keys(care.pets).forEach((k) => {
        const rec = care.pets[k] || {};
        pets[k] = {
          alive: !!rec.alive,
          energy: Number(rec.energy),
          hp: Number(rec.hp),
        };
      });
    }
    const other = {};
    g.otherKeys.forEach((k) => {
      other[k] = localStorage.getItem(k);
    });
    const toast = document.getElementById("toast");
    return {
      team,
      food: care ? care.food | 0 : 0,
      walkTaps: care && Object.prototype.hasOwnProperty.call(care, "walkTaps") ? care.walkTaps : null,
      pets,
      other,
      href: location.href,
      badge: String((document.getElementById("relBadge") || {}).textContent || ""),
      hour: new Date().getHours(),
      toast: toast ? String(toast.textContent || "").trim() : "",
      toastShow: !!(toast && toast.classList && toast.classList.contains("show")),
      ask: !!(document.getElementById("askMask") && document.getElementById("askMask").classList.contains("show")),
      cloze: !!document.getElementById("acloze-root"),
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
    return { pets, byPet, n: words.length };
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
        bag: [],
        lastTick: payload.lastTick || Date.now(),
        seeded: true,
        heroId: -1,
        swaps: 0,
        careV: 3,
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
  if (snap.hour >= 9 && snap.hour < 22) passCheck(results, prefix + "-clock-daytime", { hour: snap.hour });
  else failCheck(results, prefix + "-clock-daytime", { hour: snap.hour });
  return snap;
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

async function dumpWorld(page) {
  return page.evaluate(() => {
    const dbg = window.World && window.World.debug ? window.World.debug() : null;
    const canvas = document.getElementById("map");
    return {
      spots: (dbg && dbg.spots) || [],
      prev: dbg && dbg.prev,
      next: dbg && dbg.next,
      hero: dbg && dbg.hero,
      cssW: canvas ? canvas.clientWidth : 0,
      cssH: canvas ? canvas.clientHeight : 0,
    };
  });
}

function dist(a, b) {
  const dx = (a.x || 0) - (b.x || 0);
  const dy = (a.y || 0) - (b.y || 0);
  return Math.sqrt(dx * dx + dy * dy);
}

function pickEmptyPoints(world, n) {
  const w = world.cssW || 1;
  const h = world.cssH || 1;
  const blockers = [];
  (world.spots || []).forEach((s) => blockers.push({ x: s.x, y: s.y, r: 56 }));
  if (world.prev) blockers.push({ x: world.prev.x, y: world.prev.y, r: 64 });
  if (world.next) blockers.push({ x: world.next.x, y: world.next.y, r: 64 });
  if (world.hero) blockers.push({ x: world.hero.x, y: world.hero.y, r: 36 });
  const out = [];
  const stepX = Math.max(48, Math.floor(w / 8));
  const stepY = Math.max(48, Math.floor(h / 6));
  for (let y = 36; y < h - 36 && out.length < n; y += stepY) {
    for (let x = 36; x < w - 36 && out.length < n; x += stepX) {
      const p = { x, y };
      let ok = true;
      for (let i = 0; i < blockers.length; i++) {
        if (dist(p, blockers[i]) < blockers[i].r) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for (let j = 0; j < out.length; j++) {
        if (dist(p, out[j]) < 44) {
          ok = false;
          break;
        }
      }
      if (ok) out.push(p);
    }
  }
  return out;
}

async function waitHeroNear(page, dest) {
  await page.waitForFunction(
    (pt) => {
      const dbg = window.World && window.World.debug ? window.World.debug() : null;
      if (!dbg || !dbg.hero) return false;
      const dx = dbg.hero.x - pt.x;
      const dy = dbg.hero.y - pt.y;
      return dx * dx + dy * dy <= 64;
    },
    dest,
    { timeout: WALK_MS }
  );
}

async function walkEmpty(page, dest, dupTap) {
  await closeIfShown(page, "mapMask", "#mapClose");
  await tapCanvas(page, dest);
  if (dupTap) await tapCanvas(page, dest);
  await waitHeroNear(page, dest);
  await page.waitForTimeout(80);
}

async function finishEnglishWarmup(page) {
  if (!await page.locator("#karsonEnglishMask.show").count()) return;
  if (await page.locator("#karsonEnglishSkip").count()) await tapSel(page, "#karsonEnglishSkip");
  await tapSel(page, "#karsonEnglishNext");
}

async function encounterOpen(page, game) {
  return page.evaluate((alpha) => {
    if (alpha) return !!document.getElementById("acloze-root");
    const ask = document.getElementById("askMask");
    const english = document.getElementById("karsonEnglishMask");
    return !!((ask && ask.classList.contains("show")) || (english && english.classList.contains("show")));
  }, game.extraWait === "alpha");
}

async function walkToMonster(page, game) {
  await closeIfShown(page, "mapMask", "#mapClose");
  const world = await dumpWorld(page);
  const open = (world.spots || []).filter((s) => !s.outcome);
  if (!open.length) throw new Error("no unlocked monster");
  const spot = open[0];
  await tapCanvas(page, spot);
  await page.waitForFunction(
    (alpha) => {
      if (alpha) return !!document.getElementById("acloze-root");
      const ask = document.getElementById("askMask");
      const english = document.getElementById("karsonEnglishMask");
      return !!((ask && ask.classList.contains("show")) || (english && english.classList.contains("show")));
    },
    game.extraWait === "alpha",
    { timeout: WALK_MS }
  );
  if (game.extraWait !== "alpha") await finishEnglishWarmup(page);
  return spot;
}

async function dismissEncounter(page, game) {
  if (game.extraWait === "alpha") {
    if (await page.evaluate(() => !!document.getElementById("acloze-root"))) {
      await tapSel(page, "#acloze-root .acloze-reveal");
      await page.waitForFunction(
        () => {
          const root = document.getElementById("acloze-root");
          return !!(root && root.getAttribute("data-phase") === "grade");
        },
        null,
        { timeout: STEP_MS }
      );
      const n = await page.locator("#acloze-root .acloze-rate-row").count();
      for (let i = 0; i < n; i++) {
        await tapSel(
          page,
          '.acloze-rate-row[data-rate-row="' + i + '"] .acloze-rate-btn[data-grade="wrong"]'
        );
      }
    }
  } else if (await encounterOpen(page, game)) {
    await finishEnglishWarmup(page);
    await tapSel(page, "#noBtn");
  }
  await page.waitForFunction(
    () => {
      const miss = document.getElementById("missMask");
      return !!(miss && miss.classList.contains("show"));
    },
    null,
    { timeout: STEP_MS }
  );
  await tapSel(page, "#missClose");
  await page.waitForFunction(
    () => {
      const miss = document.getElementById("missMask");
      const ask = document.getElementById("askMask");
      return (
        !(miss && miss.classList.contains("show")) &&
        !(ask && ask.classList.contains("show")) &&
        !document.getElementById("acloze-root")
      );
    },
    null,
    { timeout: STEP_MS }
  );
  await waitReady(page, game.extraWait);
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

async function runGame(page, origin, outDir, results, game) {
  const prefix = game.id;
  const cons = [];
  attachConsole(page, cons);

  await enterFromHub(page, origin, game, results, prefix);
  const map = await pickPets(page);
  if (map.pets.length < 4) {
    failCheck(results, prefix + "-enough-pets", map);
    return;
  }
  const team = map.pets.slice(0, 3);
  const bench = map.pets.filter((p) => team.indexOf(p) < 0)[0];
  const ownedIds = team.concat([bench]).map((p) => map.byPet[p]);
  const seedPets = {};
  seedPets[team[0]] = { energy: TEAM_ENERGY[0], hp: TEAM_HP[0] };
  seedPets[team[1]] = { energy: TEAM_ENERGY[1], hp: TEAM_HP[1] };
  seedPets[team[2]] = { energy: TEAM_ENERGY[2], hp: TEAM_HP[2] };
  seedPets[bench] = { energy: BENCH_ENERGY, hp: BENCH_HP };
  const frozenNow = await page.evaluate(() => Date.now());
  await seedFixture(page, game, {
    team,
    ownedIds,
    pets: seedPets,
    food: FOOD,
    lastTick: frozenNow,
  });
  await reloadGame(page, origin, game);

  let snap = await snapshot(page, game);
  if (
    snap.team.length === 3 &&
    sameTeamEnergy(snap, team, TEAM_ENERGY) &&
    sameHpFood(snap, team, bench) &&
    walkTapsOf(snap) === 0
  ) {
    passCheck(results, prefix + "-old-save-walk-taps-zero", {
      team: snap.team,
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
    });
  } else {
    failCheck(results, prefix + "-old-save-walk-taps-zero", {
      team: snap.team,
      expect: team,
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      food: snap.food,
    });
  }

  let world = await dumpWorld(page);
  let dests = pickEmptyPoints(world, 8);
  if (dests.length < 6) {
    failCheck(results, prefix + "-empty-walk-points", { n: dests.length, world });
    return;
  }
  passCheck(results, prefix + "-empty-walk-points", dests.length);

  await walkEmpty(page, dests[0], true);
  snap = await snapshot(page, game);
  if (sameTeamEnergy(snap, team, TEAM_ENERGY) && sameHpFood(snap, team, bench) && walkTapsOf(snap) === 1) {
    passCheck(results, prefix + "-dup-tap-counts-once", { walkTaps: snap.walkTaps, energy: teamStats(snap, team) });
  } else {
    failCheck(results, prefix + "-dup-tap-counts-once", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      food: snap.food,
    });
  }

  await walkEmpty(page, dests[1], false);
  await walkEmpty(page, dests[2], false);
  snap = await snapshot(page, game);
  if (sameTeamEnergy(snap, team, TEAM_ENERGY) && sameHpFood(snap, team, bench) && walkTapsOf(snap) === 3) {
    passCheck(results, prefix + "-three-free", { walkTaps: snap.walkTaps, energy: teamStats(snap, team) });
  } else {
    failCheck(results, prefix + "-three-free", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      food: snap.food,
    });
  }

  const afterFree = TEAM_ENERGY.slice();
  await walkEmpty(page, dests[3], false);
  snap = await snapshot(page, game);
  const charged1 = afterFree.map((n) => n - COST);
  await shot(page, outDir, prefix + "-fourth-walk.jpg", results);
  if (sameTeamEnergy(snap, team, charged1) && sameHpFood(snap, team, bench) && walkTapsOf(snap) === 3) {
    passCheck(results, prefix + "-fourth-minus-five-each", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      toast: snap.toast,
    });
  } else {
    failCheck(results, prefix + "-fourth-minus-five-each", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      expect: charged1,
      food: snap.food,
      bench: petRec(snap, bench),
    });
  }
  if (sameHpFood(snap, team, bench)) passCheck(results, prefix + "-no-food-hp-bench", { food: snap.food });
  else failCheck(results, prefix + "-no-food-hp-bench", { food: snap.food, bench: petRec(snap, bench), team: teamStats(snap, team) });

  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  if (sameTeamEnergy(snap, team, charged1) && sameHpFood(snap, team, bench) && walkTapsOf(snap) === 3) {
    passCheck(results, prefix + "-reload-no-replay", { walkTaps: snap.walkTaps, energy: teamStats(snap, team) });
  } else {
    failCheck(results, prefix + "-reload-no-replay", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      expect: charged1,
    });
  }

  world = await dumpWorld(page);
  dests = pickEmptyPoints(world, 8);
  if (dests.length < 5) {
    failCheck(results, prefix + "-empty-walk-points-after-reload", dests.length);
    return;
  }
  await walkEmpty(page, dests[0], false);
  snap = await snapshot(page, game);
  const charged2 = charged1.map((n) => n - COST);
  if (sameTeamEnergy(snap, team, charged2) && sameHpFood(snap, team, bench) && walkTapsOf(snap) === 3) {
    passCheck(results, prefix + "-fifth-minus-five-each", { energy: teamStats(snap, team) });
  } else {
    failCheck(results, prefix + "-fifth-minus-five-each", {
      energy: teamStats(snap, team),
      expect: charged2,
      walkTaps: snap.walkTaps,
    });
  }

  await walkToMonster(page, game);
  snap = await snapshot(page, game);
  const charged3 = charged2.map((n) => Math.max(0, n - COST));
  if (sameTeamEnergy(snap, team, charged3) && walkTapsOf(snap) === 0 && (snap.ask || snap.cloze)) {
    passCheck(results, prefix + "-encounter-reset", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      ask: snap.ask,
      cloze: snap.cloze,
    });
  } else {
    failCheck(results, prefix + "-encounter-reset", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      expect: charged3,
      ask: snap.ask,
      cloze: snap.cloze,
    });
  }
  await dismissEncounter(page, game);

  world = await dumpWorld(page);
  dests = pickEmptyPoints(world, 8);
  if (dests.length < 5) {
    failCheck(results, prefix + "-empty-walk-points-after-encounter", dests.length);
    return;
  }
  await walkEmpty(page, dests[0], false);
  await walkEmpty(page, dests[1], false);
  await walkEmpty(page, dests[2], false);
  snap = await snapshot(page, game);
  if (sameTeamEnergy(snap, team, charged3) && sameHpFood(snap, team, bench) && walkTapsOf(snap) === 3) {
    passCheck(results, prefix + "-retry-three-free", { walkTaps: snap.walkTaps, energy: teamStats(snap, team) });
  } else {
    failCheck(results, prefix + "-retry-three-free", {
      walkTaps: snap.walkTaps,
      energy: teamStats(snap, team),
      expect: charged3,
    });
  }

  await walkEmpty(page, dests[3], false);
  snap = await snapshot(page, game);
  const charged4 = charged3.map((n) => Math.max(0, n - COST));
  if (sameTeamEnergy(snap, team, charged4) && sameHpFood(snap, team, bench) && walkTapsOf(snap) === 3) {
    passCheck(results, prefix + "-retry-fourth-minus-five-each", { energy: teamStats(snap, team) });
  } else {
    failCheck(results, prefix + "-retry-fourth-minus-five-each", {
      energy: teamStats(snap, team),
      expect: charged4,
      walkTaps: snap.walkTaps,
    });
  }

  const cross = otherUntouched(snap, game);
  if (cross.ok) passCheck(results, prefix + "-other-game-untouched", true);
  else failCheck(results, prefix + "-other-game-untouched", cross.cross);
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
        "node tests/walk-energy-flow.cjs --out <folder>",
        "  --workspace <repo>   default: repo root",
        "  --suite karson|alpha|all",
        "Serves workspace on 127.0.0.1. Writes JPEG + JSON into --out.",
      ].join("\n")
    );
    return;
  }

  const workspace = path.resolve(arg("--workspace", path.join(__dirname, "..")));
  const out = path.resolve(arg("--out", path.join(process.env.TEMP || os.tmpdir(), "house44-walk")));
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
    invoke: 'node tests/walk-energy-flow.cjs --workspace "' + workspace + '" --out "' + out + '"',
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
