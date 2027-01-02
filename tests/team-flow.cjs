"use strict";

/**
 * End-to-end team flow for Karson word-adventure and Alpha humanities.
 * Isolated headless Edge. Fresh profile per suite. No repo writes.
 * Actions go through hub links and taps. Fixtures may seed isolated localStorage.
 *
 *   set PLAYWRIGHT_MODULE=C:\Users\Yanson\Documents\Codex\2026-12-23\skydive\work\node_modules\playwright
 *   node tests/team-flow.cjs --out %TEMP%\team42
 *   node tests/team-flow.cjs --suite karson|alpha|all --out %TEMP%\team42
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const vm = require("vm");
const os = require("os");

const PLAYWRIGHT_CANDIDATES = [process.env.PLAYWRIGHT_MODULE, "playwright"].filter(Boolean);
const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

const IPAD_LAND = { width: 1024, height: 768 };
const IPAD_PORT = { width: 768, height: 1024 };
const STEP_MS = 8000;
const WALK_MS = 12000;
const SUITE_MS = 300000;
const JPEG_Q = 42;
const TEAM_MAX = 3;
const STALE = ["邀請同行", "收養", "回家", "屋企", "領養／組隊"];
const KARSON_KEYS = [
  "xiaolong-v36",
  "xiaolong-v36-hw",
  "xiaolong-v36-rawbak",
  "xiaolong-v36-care",
  "xiaolong-v36-explore",
  "xiaolong-v36-nolegacy",
  "v36-rare",
];
const ALPHA_KEYS = [
  "alpha-hum-v36",
  "alpha-hum-v36-hw",
  "alpha-hum-v36-rawbak",
  "alpha-hum-v36-care",
  "alpha-hum-v36-explore",
  "alpha-hum-v36-nolegacy",
];

const SEL = {
  root: "#acloze-root",
  dialog: "#acloze-root .acloze-dialog",
  reveal: "#acloze-root .acloze-reveal",
  rateRow: "#acloze-root .acloze-rate-row",
};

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
  page.on("requestfailed", (req) => {
    const url = String(req.url() || "");
    const err = req.failure() && req.failure().errorText ? req.failure().errorText : "";
    if (String(err).indexOf("ERR_NAME_NOT_RESOLVED") >= 0) {
      bag.dns = bag.dns || [];
      bag.dns.push(clip(url + " " + err, 180));
      return;
    }
    if (url.indexOf("127.0.0.1") >= 0 || url.indexOf("localhost") >= 0) {
      bag.push({ type: "requestfailed", text: clip(url + " " + err, 180) });
    }
  });
}

async function shot(page, outDir, name, results) {
  const dest = path.join(outDir, name);
  await page.screenshot({ path: dest, type: "jpeg", quality: JPEG_Q, scale: "css" });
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
    // Prevent the disposable hub from contacting live sync services.
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost", "--disable-extensions", "--no-first-run", "--disable-sync", "--disable-background-networking"],
  });
  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(STEP_MS);
  page.setDefaultNavigationTimeout(20000);
  return { context, page };
}

async function waitReady(page, extraWait) {
  await page.waitForSelector("#map", { timeout: 12000 });
  await page.waitForFunction(
    (needAlpha) =>
      window.Trip &&
      window.World &&
      typeof window.World.debug === "function" &&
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

async function tapSel(page, sel) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  await loc.tap();
}

async function tapText(page, text, rootSel) {
  const root = rootSel ? page.locator(rootSel) : page;
  const loc = root.getByRole("button", { name: text, exact: true }).first();
  if ((await loc.count()) > 0) {
    await loc.waitFor({ state: "visible", timeout: STEP_MS });
    await loc.tap();
    return true;
  }
  const loose = root.locator("button, [role=button], a").filter({ hasText: text }).first();
  if ((await loose.count()) === 0) return false;
  await loose.waitFor({ state: "visible", timeout: STEP_MS });
  await loose.tap();
  return true;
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

async function closeOverlays(page) {
  for (let i = 0; i < 10; i++) {
    const st = await page.evaluate(() => {
      const mask = (id) => {
        const el = document.getElementById(id);
        return !!(el && el.classList && el.classList.contains("show"));
      };
      const album = document.getElementById("pzPrizeModal");
      const care = document.getElementById("careModal");
      return {
        cloze: !!document.getElementById("acloze-root"),
        cele: mask("celeMask"),
        win: mask("winMask"),
        miss: mask("missMask"),
        ask: mask("askMask"),
        maps: mask("mapMask"),
        album: !!(album && album.classList.contains("pz-on")),
        care: !!care,
      };
    });
    // A swap picker can cover the album or win screen it came from.
    if (st.care) {
      await closeHouse(page);
      continue;
    }
    if (st.cloze) break;
    if (st.cele) {
      await tapSel(page, "#celeGo").catch(() => {});
      continue;
    }
    if (st.win) {
      await tapSel(page, "#winClose").catch(() => {});
      continue;
    }
    if (st.miss) {
      await tapSel(page, "#missClose").catch(() => {});
      continue;
    }
    if (st.ask) break;
    if (st.maps) {
      await tapSel(page, "#mapClose").catch(() => {});
      continue;
    }
    if (st.album) {
      await tapSel(page, "#pzPrizeModal [data-pz-close]").catch(() => {});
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

async function dumpWorld(page) {
  return page.evaluate(() => {
    const dbg = window.World && window.World.debug ? window.World.debug() : null;
    return {
      spots: (dbg && dbg.spots) || [],
      hero: dbg && dbg.hero,
    };
  });
}

async function tapOpenSpot(page, skipPets) {
  await closeOverlays(page);
  const st = await dumpWorld(page);
  const open = (st.spots || []).filter((s) => !s.outcome);
  let spot = null;
  if (skipPets && skipPets.length) {
    spot = await page.evaluate((ids) => {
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
      const skipMap = {};
      (ids || []).forEach((p) => {
        skipMap[p | 0] = true;
      });
      const dbg = window.World && window.World.debug ? window.World.debug() : null;
      const spots = (dbg && dbg.spots) || [];
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i];
        if (s.outcome) continue;
        if (!skipMap[petOf(s.id)]) return s;
      }
      return null;
    }, skipPets);
  }
  if (!spot) spot = open[0] || (st.spots || [])[0];
  if (!spot) throw new Error("no monster spot");
  await tapCanvas(page, spot);
  return spot;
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

async function finishEnglishWarmup(page) {
  if (!await page.locator("#karsonEnglishMask.show").count()) return;
  if (await page.locator("#karsonEnglishSkip").count()) await tapSel(page, "#karsonEnglishSkip");
  await tapSel(page, "#karsonEnglishNext");
}

async function waitAsk(page, timeout) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    await finishEnglishWarmup(page);
    if (await page.locator("#askMask.show").count()) return true;
    await page.waitForTimeout(50);
  }
  return false;
}

async function waitCloze(page, timeout) {
  await page.waitForSelector(SEL.dialog, { state: "visible", timeout: timeout || WALK_MS });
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

async function rateBlank(page, index, grade) {
  const sel = SEL.rateRow + '[data-rate-row="' + index + '"] .acloze-rate-btn[data-grade="' + grade + '"]';
  const loc = page.locator(sel).first();
  if ((await loc.count()) === 0) {
    await tapSel(page, SEL.rateRow + ":nth-child(" + (index + 1) + ') .acloze-rate-btn[data-grade="' + grade + '"]');
    return;
  }
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  await loc.tap();
}

async function winKarson(page, skipPets) {
  const spot = await tapOpenSpot(page, skipPets);
  const opened = await waitAsk(page, WALK_MS);
  if (!opened) throw new Error("karson ask did not open");
  const clock = await page.evaluate(() => {
    const clockEl = document.getElementById("askClock");
    const num = document.getElementById("askClockNum");
    return {
      hidden: clockEl ? !!clockEl.hidden : null,
      num: num ? String(num.textContent || "") : "",
    };
  });
  await tapSel(page, "#okBtn");
  const won = await waitMask(page, "winMask", 4000);
  return { spot, clock, won };
}

async function winAlpha(page, skipPets) {
  const spot = await tapOpenSpot(page, skipPets);
  await waitCloze(page, WALK_MS);
  const q = await openedAlphaQuestion(page);
  if (!q || !Array.isArray(q.answers) || !q.answers.length) throw new Error("alpha question missing");
  await tapSel(page, SEL.reveal);
  await page.waitForFunction(
    () => document.getElementById("acloze-root") && document.getElementById("acloze-root").getAttribute("data-phase") === "grade",
    null,
    { timeout: STEP_MS }
  );
  for (let i = 0; i < q.answers.length; i++) await rateBlank(page, i, "right");
  await page.waitForTimeout(520);
  const won = await waitMask(page, "winMask", 4000);
  return { spot, q, won };
}

async function snapshot(page, game) {
  return page.evaluate((g) => {
    const tripRaw = localStorage.getItem(g.tripKey);
    const careRaw = localStorage.getItem(g.careKey);
    let trip = null;
    let care = null;
    try { trip = tripRaw ? JSON.parse(tripRaw) : null; } catch (e) { trip = { parse: false }; }
    try { care = careRaw ? JSON.parse(careRaw) : null; } catch (e) { care = { parse: false }; }
    const words = window.WORDS || [];
    const team = window.Trip && window.Trip.team ? window.Trip.team.slice() : [];
    const marks = window.Trip && window.Trip.marks ? Array.prototype.slice.call(window.Trip.marks) : [];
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
    const owned = [];
    for (let i = 0; i < marks.length; i++) {
      if ((marks[i] | 0) >= 1) owned.push({ id: i, mark: marks[i] | 0, pet: petOf(i), word: words[i] && words[i].word });
    }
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
    return {
      team,
      marks,
      owned,
      food: care ? care.food | 0 : 0,
      lastTick: care ? care.lastTick : null,
      careV: care ? care.careV | 0 : 0,
      heroId: care ? care.heroId : -1,
      pets,
      other,
      keys,
      href: location.href,
      badge: String((document.getElementById("relBadge") || {}).textContent || ""),
      careOpen: !!document.getElementById("careModal"),
      winOpen: !!(document.getElementById("winMask") && document.getElementById("winMask").classList.contains("show")),
      albumOpen: !!(document.getElementById("pzPrizeModal") && document.getElementById("pzPrizeModal").classList.contains("pz-on")),
    };
  }, game);
}

function visibleStale(text) {
  const hay = String(text || "").split("退出隊伍").join("");
  const hits = [];
  STALE.forEach((w) => {
    if (hay.indexOf(w) >= 0) hits.push(w);
  });
  if (hay.indexOf("出隊") >= 0) hits.push("出隊");
  return hits;
}

async function pageText(page) {
  return page.evaluate(() => {
    const bits = [document.body ? document.body.innerText : ""];
    const care = document.getElementById("careModal");
    if (care) bits.push(care.innerText || "");
    const album = document.getElementById("pzPrizeModal");
    if (album) bits.push(album.innerText || "");
    const win = document.getElementById("winMask");
    if (win && win.classList.contains("show")) bits.push(win.innerText || "");
    return bits.join("\n");
  });
}

async function houseState(page) {
  return page.evaluate(() => {
    const modal = document.getElementById("careModal");
    if (!modal) return { open: false };
    const cards = Array.from(modal.querySelectorAll(".careCard"));
    const buttons = Array.from(modal.querySelectorAll("button")).map((b) => String(b.textContent || "").trim());
    const names = cards.map((c) => {
      const n = c.querySelector(".careName");
      return n ? String(n.textContent || "").trim() : String(c.textContent || "").trim();
    });
    return {
      open: true,
      title: String((modal.querySelector("#careTitle") || {}).textContent || ""),
      cards: cards.length,
      names,
      buttons,
      text: String(modal.innerText || ""),
      team: window.Trip && window.Trip.team ? window.Trip.team.slice() : [],
    };
  });
}

async function openHouse(page) {
  await closeOverlays(page);
  await tapSel(page, "#careBtn");
  await page.waitForSelector("#careModal", { timeout: STEP_MS });
}

async function closeHouse(page) {
  const open = await page.evaluate(() => !!document.getElementById("careModal"));
  if (!open) return;
  await tapSel(page, "#careModal .careClose");
  await page.waitForFunction(() => !document.getElementById("careModal"), null, { timeout: STEP_MS });
}

async function openAlbum(page) {
  await closeOverlays(page);
  await tapSel(page, "#albumBtn");
  await page.waitForSelector("#pzPrizeModal.pz-on", { timeout: STEP_MS });
}

async function openAlbumDetail(page, wordId) {
  await openAlbum(page);
  const tile = page.locator('#pzPrizeModal [data-pz-tile="' + wordId + '"]:not(.pz-lock)').first();
  await tile.waitFor({ state: "visible", timeout: STEP_MS });
  await tile.tap();
  await page.waitForSelector("#pzDetailTitle", { timeout: STEP_MS });
}

function sameTeam(a, b) {
  const x = (a || []).map((n) => n | 0);
  const y = (b || []).map((n) => n | 0);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

function petRec(snap, pet) {
  return (snap.pets && (snap.pets[pet] || snap.pets[String(pet)])) || null;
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

async function seedFixture(page, game, spec) {
  await page.evaluate((payload) => {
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
  }, Object.assign({ tripKey: game.tripKey, careKey: game.careKey }, spec));
}

async function reloadGame(page, origin, game) {
  await page.goto(origin + game.gamePath, { waitUntil: "domcontentloaded", timeout: 20000 });
  await waitReady(page, game.extraWait);
  if (game.extraWait !== "alpha") {
    const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 2800 }).catch(() => null);
    await page.waitForTimeout(900);
    await nav;
    await waitReady(page, game.extraWait);
  }
  await closeIfShown(page, "mapMask", "#mapClose");
  await page.waitForTimeout(160);
}

async function enterFromHub(page, origin, game, results, prefix) {
  await page.goto(origin + game.hub, { waitUntil: "domcontentloaded", timeout: 20000 });
  const href = await page.locator('a.menu-item[href="' + game.href + '"]').first().getAttribute("href");
  if (href === game.href) passCheck(results, prefix + "-stable-hub-link", href);
  else failCheck(results, prefix + "-stable-hub-link", href);
  const linkSel = 'a.menu-item[href="' + game.href + '"]';
  // Karson's initial loadPage closes the drawer once the home lesson is ready.
  if (game.id === "karson") await page.waitForSelector(".menu-item[data-page].active", { state: "attached", timeout: STEP_MS });
  await page.waitForSelector("#menu-toggle", { state: "visible", timeout: STEP_MS });
  await tapSel(page, "#menu-toggle");
  try {
    await page.waitForSelector("#menu-panel.open", { timeout: STEP_MS });
    await page.locator(linkSel).first().waitFor({ state: "visible", timeout: 3500 });
  } catch (e) {
    const opened = await page.evaluate(() => {
      const panel = document.getElementById("menu-panel");
      return !!(panel && panel.classList.contains("open"));
    });
    if (!opened) await tapSel(page, "#menu-toggle");
    await page.waitForSelector("#menu-panel.open", { timeout: STEP_MS });
    await page.locator(linkSel).first().waitFor({ state: "visible", timeout: STEP_MS });
  }
  await page.locator(linkSel).first().scrollIntoViewIfNeeded();
  const other = {};
  game.otherKeys.forEach((k) => {
    other[k] = JSON.stringify({ sentinel: game.id + "-keep", k });
  });
  await page.evaluate((map) => {
    Object.keys(map).forEach((k) => localStorage.setItem(k, map[k]));
  }, other);
  await page.locator(linkSel).first().waitFor({ state: "visible", timeout: STEP_MS });
  let entered = false;
  for (let attempt = 0; attempt < 2 && !entered; attempt++) {
    if (attempt > 0) {
      const stillHub = String(page.url()).indexOf(game.gamePath.split("?")[0]) < 0;
      if (!stillHub) {
        entered = true;
        break;
      }
      const opened = await page.evaluate(() => {
        const panel = document.getElementById("menu-panel");
        return !!(panel && panel.classList.contains("open"));
      });
      if (!opened) await tapSel(page, "#menu-toggle");
      await page.locator(linkSel).first().waitFor({ state: "visible", timeout: STEP_MS });
      await page.locator(linkSel).first().scrollIntoViewIfNeeded();
    }
    const nav = page
      .waitForURL((url) => String(url).indexOf(game.gamePath.split("?")[0]) >= 0, { timeout: 20000, waitUntil: "domcontentloaded" })
      .then(() => true)
      .catch(() => false);
    const link = page.locator(linkSel).first();
    await link.tap({ timeout: 2500 }).catch(async () => {
      await link.evaluate((el) => el.click());
    });
    entered = await nav;
  }
  if (!entered) throw new Error("hub tap did not enter " + game.gamePath);
  await waitReady(page, game.extraWait);
  if (game.extraWait !== "alpha") {
    const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 2800 }).catch(() => null);
    await page.waitForTimeout(900);
    await nav;
    await waitReady(page, game.extraWait);
  }
  await closeIfShown(page, "mapMask", "#mapClose");
  const snap = await snapshot(page, game);
  if (String(snap.href).indexOf(game.gamePath.split("?")[0]) >= 0) passCheck(results, prefix + "-hub-tap-enters-game", snap.href);
  else failCheck(results, prefix + "-hub-tap-enters-game", snap.href);
  if (snap.badge === game.version) passCheck(results, prefix + "-version", snap.badge);
  else failCheck(results, prefix + "-version", snap.badge);
  return snap;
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
    const pets = Object.keys(byPet).map((k) => k | 0).sort((a, b) => a - b);
    return { pets, byPet, n: words.length };
  });
}

async function joinFromWin(page) {
  const tapped = await tapText(page, "加入隊伍", "#winMask");
  await page.waitForTimeout(220);
  return tapped;
}

async function joinFromAlbum(page, wordId) {
  await openAlbumDetail(page, wordId);
  const tapped = await tapText(page, "加入隊伍", "#pzPrizeModal");
  await page.waitForTimeout(260);
  return tapped;
}

async function confirmSwapIfNeeded(page, results, prefix, mode) {
  const house = await houseState(page);
  if (!house.open) {
    failCheck(results, prefix + "-full-opens-house", house);
    return { house, confirmed: false };
  }
  passCheck(results, prefix + "-full-opens-house", { cards: house.cards, team: house.team });
  const before = (await snapshot(page, { tripKey: "", careKey: "", otherKeys: [] })).team;
  return { house, before, mode };
}

async function tapMiddleTeammate(page, team) {
  const mid = team[1];
  const house = await houseState(page);
  const name = await page.evaluate((pet) => {
    if (typeof window.petName === "function") {
      try { return String(window.petName(pet) || ""); } catch (e) { return ""; }
    }
    return "";
  }, mid);
  if (name) {
    const swapBtn = page.locator("#careModal .swapBox button").filter({ hasText: name }).first();
    if ((await swapBtn.count()) > 0) {
      await swapBtn.tap();
      await page.waitForTimeout(160);
      return { mid, name, via: "swap-name" };
    }
    const btn = page.locator("#careModal button").filter({ hasText: name }).first();
    if ((await btn.count()) > 0) {
      await btn.tap();
      await page.waitForTimeout(160);
      return { mid, name, via: "button" };
    }
  }
  const cards = page.locator("#careModal .careCard");
  const n = await cards.count();
  if (n >= 2) {
    await cards.nth(1).tap();
    await page.waitForTimeout(160);
    return { mid, name, via: "card" };
  }
  return { mid, name, via: "none", cards: n, buttons: house.buttons };
}

async function tapConfirm(page) {
  const labels = ["確認", "確定", "確認更換", "確認換入"];
  for (const label of labels) {
    const ok = await tapText(page, label);
    if (ok) return label;
  }
  const loc = page.locator("button").filter({ hasText: /確認|確定/ }).first();
  if ((await loc.count()) > 0) {
    await loc.tap();
    return "confirm-loose";
  }
  return "";
}

async function tapCancel(page) {
  if (await tapText(page, "取消")) return "取消";
  return "";
}

async function runGame(page, origin, outDir, results, game, bank) {
  const prefix = game.id;
  const cons = [];
  attachConsole(page, cons);

  const html = fs.readFileSync(
    path.join(path.resolve(arg("--workspace", path.join(__dirname, ".."))), game.id === "karson" ? "word-adventure/index.html" : "alpha-humanities/index.html"),
    "utf8"
  );
  const htmlStale = visibleStale(html);
  const joinCtrl = html.indexOf(">加入隊伍<") >= 0 || html.indexOf('"加入隊伍"') >= 0;
  const leaveCtrl = html.indexOf(">退出隊伍<") >= 0 || html.indexOf('"退出隊伍"') >= 0;
  const migAt = html.indexOf("function migrateTeamCare()");
  const migBody = migAt >= 0 ? html.slice(migAt, migAt + 900) : "";
  const migAdopted = /applyHoursAdopted\s*\(/.test(migBody);
  const migApply = /applyHours\s*\(/.test(migBody);
  if (!htmlStale.length && joinCtrl && leaveCtrl) {
    passCheck(results, prefix + "-html-new-wording", true);
  } else {
    failCheck(results, prefix + "-html-new-wording", { stale: htmlStale, join: joinCtrl, leave: leaveCtrl });
  }
  if (migAt >= 0 && migApply && !migAdopted) passCheck(results, prefix + "-migrate-team-hours-only", true);
  else failCheck(results, prefix + "-migrate-team-hours-only", { migAt, migApply, migAdopted, body: clip(migBody, 240) });

  if (game.id === "alpha") {
    const bankOk =
      bank &&
      bank.list &&
      bank.list.length > 86 &&
      bank.firstBlanks === 219 &&
      !bank.trial &&
      String((bank.deck && bank.deck.id) || "") === "p5-hum" &&
      String((bank.deck && bank.deck.label) || "") === "小五人文科及科學";
    if (bankOk) passCheck(results, "alpha-official-bank-86-219", { n: bank.list.length, firstBlanks: bank.firstBlanks, blanks: bank.blanks });
    else failCheck(results, "alpha-official-bank-86-219", bank && { n: bank.list.length, firstBlanks: bank.firstBlanks, blanks: bank.blanks, trial: bank.trial, id: bank.deck && bank.deck.id, label: bank.deck && bank.deck.label });
  }

  await enterFromHub(page, origin, game, results, prefix);
  let snap = await snapshot(page, game);
  const emptyHouseNeeded = (snap.team || []).length === 0;
  if (emptyHouseNeeded) passCheck(results, prefix + "-fresh-empty-team", snap.team);
  else failCheck(results, prefix + "-fresh-empty-team", snap.team);

  await openHouse(page);
  let house = await houseState(page);
  await shot(page, outDir, prefix + "-house-empty.jpg", results);
  if (house.open && house.title.indexOf("寵物屋") >= 0 && house.cards === 0 && (house.team || []).length === 0) {
    passCheck(results, prefix + "-house-empty-only-team", house);
  } else {
    failCheck(results, prefix + "-house-empty-only-team", house);
  }
  const emptyStale = visibleStale(house.text + "\n" + (await pageText(page)));
  if (!emptyStale.length) passCheck(results, prefix + "-empty-no-stale", true);
  else failCheck(results, prefix + "-empty-no-stale", emptyStale);
  let dayNightText = house.text || "";
  if (dayNightText.indexOf("夜晚") < 0 && dayNightText.indexOf("日間") < 0) {
    const more = page.locator("#careModal details.careMore summary").first();
    if ((await more.count()) > 0) {
      await more.tap();
      await page.waitForTimeout(80);
      house = await houseState(page);
      dayNightText = house.text || "";
    }
    if (dayNightText.indexOf("夜晚") < 0 && dayNightText.indexOf("日間") < 0) {
      dayNightText = await page.evaluate(() => String((document.getElementById("careModal") || {}).textContent || ""));
    }
  }
  if (dayNightText.indexOf("夜晚") >= 0 || dayNightText.indexOf("日間") >= 0) passCheck(results, prefix + "-day-night-kept", true);
  else failCheck(results, prefix + "-day-night-kept", clip(dayNightText, 180));
  await closeHouse(page);

  const win = game.id === "karson" ? await winKarson(page) : await winAlpha(page);
  await shot(page, outDir, prefix + "-win.jpg", results);
  snap = await snapshot(page, game);
  if (game.id === "karson") {
    const sec = Number(win.clock && win.clock.num);
    if (win.clock && win.clock.hidden === false && sec >= 6 && sec <= 7) passCheck(results, prefix + "-timed-win", win.clock);
    else failCheck(results, prefix + "-timed-win", win.clock);
  } else {
    passCheck(results, prefix + "-reveal-grade-win", { won: win.won, blanks: win.q && win.q.answers && win.q.answers.length });
  }
  if (win.won) passCheck(results, prefix + "-win-mask", true);
  else failCheck(results, prefix + "-win-mask", win);

  const winText = await page.evaluate(() => String((document.getElementById("winMask") || {}).innerText || ""));
  const winStale = visibleStale(winText);
  if (win.won && winText.indexOf("加入隊伍") >= 0 && !winStale.length) passCheck(results, prefix + "-win-join-btn", clip(winText, 200));
  else failCheck(results, prefix + "-win-join-btn", { winText: clip(winText, 220), stale: winStale });

  if ((snap.team || []).length === 0 && snap.owned.length >= 1) passCheck(results, prefix + "-win-no-auto-join", { team: snap.team, owned: snap.owned.length });
  else failCheck(results, prefix + "-win-no-auto-join", { team: snap.team, owned: snap.owned });

  const joinedWin = await joinFromWin(page);
  snap = await snapshot(page, game);
  if (joinedWin && snap.team.length === 1) passCheck(results, prefix + "-under-cap-win-join", snap.team);
  else failCheck(results, prefix + "-under-cap-win-join", { joinedWin, team: snap.team });
  await closeHouse(page).catch(() => {});
  await closeIfShown(page, "winMask", "#winClose");
  await closeOverlays(page);

  const map = await pickPets(page);
  if (map.pets.length < 4) {
    failCheck(results, prefix + "-enough-pets", map);
    return;
  }
  const p0 = map.pets[0];
  const p1 = map.pets[1];
  const p2 = map.pets[2];
  const p3 = map.pets[3];
  const id0 = map.byPet[p0];
  const id1 = map.byPet[p1];
  const id2 = map.byPet[p2];
  const id3 = map.byPet[p3];

  await seedFixture(page, game, {
    team: [p0],
    ownedIds: [id0, id1],
    pets: {
      [p0]: { energy: 64, hp: 55, badge: "sticker" },
      [p1]: { energy: 41, hp: 33, badge: "balloon" },
    },
    food: 9,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  if (sameTeam(snap.team, [p0])) passCheck(results, prefix + "-reload-under-cap", snap.team);
  else failCheck(results, prefix + "-reload-under-cap", snap.team);

  const albumJoined = await joinFromAlbum(page, id1);
  snap = await snapshot(page, game);
  await shot(page, outDir, prefix + "-album-detail.jpg", results);
  if (albumJoined && snap.team.indexOf(p1) >= 0 && snap.team.length === 2) passCheck(results, prefix + "-album-join-under-cap", snap.team);
  else failCheck(results, prefix + "-album-join-under-cap", { albumJoined, team: snap.team });
  await closeHouse(page).catch(() => {});
  const rec1 = petRec(snap, p1);
  if (rec1 && Math.round(rec1.energy) === 41 && Math.round(rec1.hp) === 33 && rec1.badge === "balloon") {
    passCheck(results, prefix + "-join-keeps-vitals", rec1);
  } else {
    failCheck(results, prefix + "-join-keeps-vitals", rec1);
  }
  await closeOverlays(page);

  await seedFixture(page, game, {
    team: [p0, p1, p2],
    ownedIds: [id0, id1, id2, id3],
    pets: {
      [p0]: { energy: 90, hp: 88, badge: "" },
      [p1]: { energy: 51, hp: 44, badge: "sticker" },
      [p2]: { energy: 77, hp: 66, badge: "" },
      [p3]: { energy: 28, hp: 22, badge: "balloon" },
    },
    food: 8,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  const midBefore = petRec(snap, p1);
  const benchBefore = petRec(snap, p3);

  const fullWin = game.id === "karson" ? await winKarson(page, [p0, p1, p2]) : await winAlpha(page, [p0, p1, p2]);
  snap = await snapshot(page, game);
  if (fullWin.won && sameTeam(snap.team, [p0, p1, p2])) passCheck(results, prefix + "-full-win-no-auto-join", snap.team);
  else failCheck(results, prefix + "-full-win-no-auto-join", { won: fullWin.won, team: snap.team });
  const fullWinText = await page.evaluate(() => String((document.getElementById("winMask") || {}).innerText || ""));
  if (fullWin.won && fullWinText.indexOf("加入隊伍") >= 0) passCheck(results, prefix + "-full-win-join-btn", clip(fullWinText, 180));
  else failCheck(results, prefix + "-full-win-join-btn", clip(fullWinText, 220));
  await joinFromWin(page);
  house = await houseState(page);
  snap = await snapshot(page, game);
  if (house.open && sameTeam(snap.team, [p0, p1, p2])) passCheck(results, prefix + "-full-win-join-opens-house", { team: snap.team, cards: house.cards });
  else failCheck(results, prefix + "-full-win-join-opens-house", { houseOpen: house.open, team: snap.team });
  const fullCancel = await tapCancel(page);
  snap = await snapshot(page, game);
  if (fullCancel && sameTeam(snap.team, [p0, p1, p2])) passCheck(results, prefix + "-full-win-cancel-unchanged", snap.team);
  else failCheck(results, prefix + "-full-win-cancel-unchanged", { fullCancel, team: snap.team });
  await closeHouse(page).catch(() => {});
  await closeIfShown(page, "winMask", "#winClose");
  await closeOverlays(page);

  await openAlbumDetail(page, id3);
  const detailText = await page.evaluate(() => String((document.getElementById("pzPrizeModal") || {}).innerText || ""));
  if (detailText.indexOf("加入隊伍") >= 0) passCheck(results, prefix + "-album-detail-join", true);
  else failCheck(results, prefix + "-album-detail-join", clip(detailText, 200));
  await tapText(page, "加入隊伍", "#pzPrizeModal");
  await page.waitForTimeout(240);
  house = await houseState(page);
  if (house.open) passCheck(results, prefix + "-full-join-opens-house", { cards: house.cards, team: house.team });
  else failCheck(results, prefix + "-full-join-opens-house", house);
  await shot(page, outDir, prefix + "-swap-picker.jpg", results);
  const pickerText = house.text || "";
  if (house.open && pickerText.indexOf("請揀要換走邊一隻") >= 0 && pickerText.indexOf("取消") >= 0) {
    passCheck(results, prefix + "-swap-picker-visible", clip(pickerText, 180));
  } else {
    failCheck(results, prefix + "-swap-picker-visible", clip(pickerText, 220));
  }

  const pickCancel = await tapMiddleTeammate(page, [p0, p1, p2]);
  const afterPick = await snapshot(page, game);
  const confirmVisible = await page.evaluate(() => {
    const modal = document.getElementById("careModal");
    const text = modal ? String(modal.innerText || "") : "";
    return text.indexOf("取消") >= 0 && (text.indexOf("確認") >= 0 || text.indexOf("確定") >= 0);
  });
  await shot(page, outDir, prefix + "-swap-confirm.jpg", results);
  if (confirmVisible && sameTeam(afterPick.team, [p0, p1, p2])) passCheck(results, prefix + "-pick-needs-confirm", { pickCancel, team: afterPick.team });
  else failCheck(results, prefix + "-pick-needs-confirm", { pickCancel, confirmVisible, team: afterPick.team });

  const cancelled = await tapCancel(page);
  snap = await snapshot(page, game);
  if (cancelled && sameTeam(snap.team, [p0, p1, p2])) passCheck(results, prefix + "-cancel-unchanged", snap.team);
  else failCheck(results, prefix + "-cancel-unchanged", { cancelled, team: snap.team });
  const canceledBench = petRec(snap, p3);
  if (canceledBench && benchBefore && canceledBench.energy === benchBefore.energy && snap.food === afterPick.food) {
    passCheck(results, prefix + "-cancel-no-energy-transfer", canceledBench);
  } else failCheck(results, prefix + "-cancel-no-energy-transfer", { canceledBench, benchBefore });

  await joinFromAlbum(page, id3).catch(() => {});
  await tapMiddleTeammate(page, [p0, p1, p2]);
  if (await page.evaluate(() => !!document.getElementById("careModal"))) {
    await tapSel(page, "#careModal .careClose").catch(() => {});
  }
  snap = await snapshot(page, game);
  if (sameTeam(snap.team, [p0, p1, p2])) passCheck(results, prefix + "-close-unchanged", snap.team);
  else failCheck(results, prefix + "-close-unchanged", snap.team);

  await openAlbumDetail(page, id3);
  const backBtn = page.locator("#pzPrizeModal [data-pz-back]").first();
  if ((await backBtn.count()) > 0) {
    await backBtn.tap();
    await page.waitForTimeout(120);
  }
  snap = await snapshot(page, game);
  if (sameTeam(snap.team, [p0, p1, p2])) passCheck(results, prefix + "-back-unchanged", snap.team);
  else failCheck(results, prefix + "-back-unchanged", snap.team);
  await closeOverlays(page);

  await joinFromAlbum(page, id3);
  await tapMiddleTeammate(page, [p0, p1, p2]);
  const beforeConfirm = await snapshot(page, game);
  const confirmed = await tapConfirm(page);
  snap = await snapshot(page, game);
  await shot(page, outDir, prefix + "-house-swapped.jpg", results);
  if (confirmed && sameTeam(snap.team, [p0, p3, p2])) passCheck(results, prefix + "-confirm-swaps-middle-only", { confirmed, team: snap.team });
  else failCheck(results, prefix + "-confirm-swaps-middle-only", { confirmed, team: snap.team, expect: [p0, p3, p2] });
  const midAfter = petRec(snap, p1);
  const inAfter = petRec(snap, p3);
  if (midAfter && midBefore && Math.round(midAfter.energy) === Math.round(midBefore.energy) && midAfter.badge === midBefore.badge) {
    passCheck(results, prefix + "-bench-keeps-mark-energy-badge", { midAfter, mark: snap.marks[id1] });
  } else {
    failCheck(results, prefix + "-bench-keeps-mark-energy-badge", { midAfter, midBefore, mark: snap.marks[id1] });
  }
  if ((snap.marks[id1] | 0) >= 1 && (snap.marks[id3] | 0) >= 1) passCheck(results, prefix + "-collection-marks-kept", { m1: snap.marks[id1], m3: snap.marks[id3] });
  else failCheck(results, prefix + "-collection-marks-kept", { m1: snap.marks[id1], m3: snap.marks[id3] });
  // Daytime drain can tick between confirmation and the snapshot. Never allow any gain.
  if (inAfter && midAfter && benchBefore && inAfter.energy <= midAfter.energy && midAfter.energy - inAfter.energy < 0.01 &&
      inAfter.hp === benchBefore.hp && inAfter.badge === benchBefore.badge && snap.food === beforeConfirm.food) {
    passCheck(results, prefix + "-swap-inherits-slot-energy-only", { inAfter, midAfter, food: snap.food });
  } else failCheck(results, prefix + "-swap-inherits-slot-energy-only", { inAfter, midAfter, benchBefore, food: snap.food });
  await closeHouse(page).catch(() => {});
  await closeOverlays(page);

  await openHouse(page);
  house = await houseState(page);
  if (house.cards === snap.team.length && house.cards <= TEAM_MAX && house.cards === 3) {
    passCheck(results, prefix + "-house-shows-only-team-max3", house);
  } else {
    failCheck(results, prefix + "-house-shows-only-team-max3", house);
  }
  const leaveBtn = house.buttons.filter((t) => t === "退出隊伍").length;
  if (leaveBtn === 3) passCheck(results, prefix + "-leave-btn-on-team", house.buttons);
  else failCheck(results, prefix + "-leave-btn-on-team", house.buttons);

  const feedBtns = page.locator("#careModal button").filter({ hasText: /^餵食$/ });
  const feedN = await feedBtns.count();
  if (feedN === 3) passCheck(results, prefix + "-feed-only-team", feedN);
  else failCheck(results, prefix + "-feed-only-team", feedN);

  // Reproduce the free refill exploit through the actual album and house UI.
  await closeHouse(page);
  await seedFixture(page, game, {
    team: [p0, p1, p2], ownedIds: [id0, id1, id2, id3],
    pets: {
      [p0]: { energy: 78, hp: 74 }, [p1]: { energy: 0, hp: 83 },
      [p2]: { energy: 39, hp: 68 }, [p3]: { energy: 100, hp: 47, badge: "balloon" },
    },
    food: 9,
  });
  await reloadGame(page, origin, game);
  await joinFromAlbum(page, id3);
  await tapMiddleTeammate(page, [p0, p1, p2]);
  const zeroBefore = await snapshot(page, game);
  const zeroConfirm = await tapConfirm(page);
  for (const stage of ["confirmed", "reloaded"]) {
    if (stage === "reloaded") await reloadGame(page, origin, game);
    const current = await snapshot(page, game);
    const incoming = petRec(current, p3);
    const outgoing = petRec(current, p1);
    const label = prefix + "-zero-slot-" + stage;
    const evidence = { team: current.team, incoming, outgoing, food: current.food };
    if (zeroConfirm && petRec(zeroBefore, p1)?.energy === 0 && petRec(zeroBefore, p3)?.energy === 100 &&
        sameTeam(current.team, [p0, p3, p2]) && incoming?.energy === 0 && outgoing?.energy === 0 &&
        Math.round(incoming.hp) === 47 && Math.round(outgoing.hp) === 83 && incoming.badge === "balloon" &&
        current.food === 9 && Math.round(petRec(current, p0)?.energy) === 78 && Math.round(petRec(current, p2)?.energy) === 39) {
      passCheck(results, label, evidence);
    } else failCheck(results, label, evidence);
  }

  await seedFixture(page, game, {
    team: [p0, p3, p2],
    ownedIds: [id0, id1, id2, id3],
    pets: {
      [p0]: { energy: 40, hp: 40, badge: "" },
      [p1]: { energy: 28, hp: 22, badge: "sticker" },
      [p2]: { energy: 40, hp: 40, badge: "" },
      [p3]: { energy: 40, hp: 40, badge: "balloon" },
    },
    food: 6,
  });
  await reloadGame(page, origin, game);
  await openHouse(page);
  const food0 = (await snapshot(page, game)).food;
  const feedOne = page.locator("#careModal .careCard").nth(0).locator("button").filter({ hasText: "餵食" }).first();
  if ((await feedOne.count()) > 0) await feedOne.tap();
  else await tapText(page, "餵食", "#careModal");
  await page.waitForTimeout(160);
  snap = await snapshot(page, game);
  const fed = petRec(snap, p0);
  const benchFed = petRec(snap, p1);
  if (fed && fed.energy > 40 && snap.food === food0 - 1) passCheck(results, prefix + "-feed-team-costs-food", { fed, food: snap.food });
  else failCheck(results, prefix + "-feed-team-costs-food", { fed, food: snap.food, food0 });
  if (benchFed && Math.round(benchFed.energy) === 28) passCheck(results, prefix + "-feed-skips-bench", benchFed);
  else failCheck(results, prefix + "-feed-skips-bench", benchFed);
  await closeHouse(page);

  await openHouse(page);
  const leave = page.locator("#careModal button").filter({ hasText: "退出隊伍" }).first();
  const beforeLeave = await snapshot(page, game);
  const leavePet = beforeLeave.team[0];
  const leaveRec = petRec(beforeLeave, leavePet);
  const leaveFood = beforeLeave.food;
  if ((await leave.count()) > 0) await leave.tap();
  await page.waitForTimeout(160);
  snap = await snapshot(page, game);
  const afterLeave = petRec(snap, leavePet);
  if (snap.team.indexOf(leavePet) < 0 && snap.team.length === 2) passCheck(results, prefix + "-leave-returns-collection", snap.team);
  else failCheck(results, prefix + "-leave-returns-collection", snap.team);
  if (
    afterLeave &&
    leaveRec &&
    Math.round(afterLeave.energy) === Math.round(leaveRec.energy) &&
    Math.round(afterLeave.hp) === Math.round(leaveRec.hp) &&
    afterLeave.badge === leaveRec.badge &&
    snap.food === leaveFood
  ) {
    passCheck(results, prefix + "-leave-no-loss-no-cost", { afterLeave, food: snap.food });
  } else {
    failCheck(results, prefix + "-leave-no-loss-no-cost", { afterLeave, leaveRec, food: snap.food, leaveFood });
  }
  await closeHouse(page);

  const rejoinId = leavePet === p0 ? id0 : leavePet === p3 ? id3 : id2;
  await joinFromAlbum(page, rejoinId);
  snap = await snapshot(page, game);
  const rejoined = petRec(snap, leavePet);
  if (snap.team.indexOf(leavePet) >= 0 && rejoined && leaveRec && Math.round(rejoined.energy) === Math.round(leaveRec.energy)) {
    passCheck(results, prefix + "-rejoin-frozen-vitals", { team: snap.team, rejoined });
  } else {
    failCheck(results, prefix + "-rejoin-frozen-vitals", { team: snap.team, rejoined, leaveRec });
  }
  await closeOverlays(page);

  const dayTick = Date.now() - 4 * 3600000;
  const hour = new Date().getHours();
  await seedFixture(page, game, {
    team: [p0, p2],
    ownedIds: [id0, id1, id2, id3],
    pets: {
      [p0]: { energy: 80, hp: 80, badge: "" },
      [p1]: { energy: 80, hp: 80, badge: "sticker" },
      [p2]: { energy: 80, hp: 80, badge: "" },
      [p3]: { energy: 80, hp: 80, badge: "" },
    },
    food: 5,
    lastTick: dayTick,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  const teamDrain = petRec(snap, p0);
  const benchDrain = petRec(snap, p1);
  if (hour >= 9 && hour < 22) {
    if (teamDrain && teamDrain.energy < 79) passCheck(results, prefix + "-drain-active-team", teamDrain);
    else failCheck(results, prefix + "-drain-active-team", { teamDrain, hour });
  } else {
    passCheck(results, prefix + "-drain-night-skipped", { hour, teamDrain });
  }
  if (benchDrain && Math.round(benchDrain.energy) === 80 && Math.round(benchDrain.hp) === 80) {
    passCheck(results, prefix + "-bench-frozen-no-drain", benchDrain);
  } else {
    failCheck(results, prefix + "-bench-frozen-no-drain", benchDrain);
  }

  await seedFixture(page, game, {
    team: [p0, p1, p2],
    ownedIds: [id0, id1, id2, id3],
    pets: {
      [p0]: { energy: 70, hp: 70 },
      [p1]: { energy: 60, hp: 60 },
      [p2]: { energy: 50, hp: 50 },
      [p3]: { energy: 44, hp: 41, badge: "balloon" },
    },
    food: 4,
    lastTick: Date.now() - 4 * 3600000,
    careV: 2,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  const extra = petRec(snap, p3);
  const aliveN = [p0, p1, p2, p3].filter((pet) => {
    const rec = petRec(snap, pet);
    return rec && rec.alive;
  }).length;
  if (aliveN === 4 && sameTeam(snap.team, [p0, p1, p2]) && (snap.marks[id3] | 0) >= 1) {
    passCheck(results, prefix + "-legacy-four-alive-three-team", { team: snap.team, aliveN, mark: snap.marks[id3], careV: snap.careV });
  } else {
    failCheck(results, prefix + "-legacy-four-alive-three-team", { team: snap.team, aliveN, mark: snap.marks[id3], extra, careV: snap.careV });
  }
  if (extra && extra.alive && extra.badge === "balloon" && Math.round(extra.energy) === 44 && Math.round(extra.hp) === 41) {
    passCheck(results, prefix + "-legacy-extra-keeps-badge-stats", extra);
  } else {
    failCheck(results, prefix + "-legacy-extra-keeps-badge-stats", extra);
  }
  if (hour >= 9 && hour < 22) {
    const lead = petRec(snap, p0);
    if (lead && lead.energy < 69) passCheck(results, prefix + "-legacy-team-still-drains", lead);
    else failCheck(results, prefix + "-legacy-team-still-drains", { lead, hour });
    if (extra && extra.energy >= 43.5) passCheck(results, prefix + "-legacy-extra-not-drained", extra);
    else failCheck(results, prefix + "-legacy-extra-not-drained", extra);
  } else if (extra && Math.round(extra.energy) === 44) {
    passCheck(results, prefix + "-legacy-extra-not-drained", extra);
  } else {
    failCheck(results, prefix + "-legacy-extra-not-drained", extra);
  }

  await seedFixture(page, game, {
    team: [p0, p1, p2, p3],
    ownedIds: [id0, id1, id2, id3],
    pets: {
      [p0]: { energy: 70, hp: 70 },
      [p1]: { energy: 60, hp: 60 },
      [p2]: { energy: 50, hp: 50 },
      [p3]: { energy: 44, hp: 41, badge: "balloon" },
    },
    food: 4,
    lastTick: Date.now() - 3 * 3600000,
    careV: 2,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  const overExtra = petRec(snap, p3);
  if (sameTeam(snap.team, [p0, p1, p2]) && (snap.marks[id3] | 0) >= 1) passCheck(results, prefix + "-legacy-four-keeps-three", { team: snap.team, mark: snap.marks[id3] });
  else failCheck(results, prefix + "-legacy-four-keeps-three", { team: snap.team, mark: snap.marks[id3] });
  if (overExtra && overExtra.alive && overExtra.badge === "balloon" && Math.round(overExtra.energy) === 44 && Math.round(overExtra.hp) === 41) {
    passCheck(results, prefix + "-legacy-over3-extra-stats", overExtra);
  } else {
    failCheck(results, prefix + "-legacy-over3-extra-stats", overExtra);
  }

  await seedFixture(page, game, {
    team: [p0, p2],
    ownedIds: [id0, id1, id2],
    pets: {
      [p0]: { energy: 80, hp: 80, badge: "" },
      [p1]: { energy: 1, hp: 1, badge: "sticker" },
      [p2]: { energy: 80, hp: 80, badge: "" },
    },
    food: 4,
    lastTick: Date.now() - 4 * 3600000,
    careV: 2,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  const fragile = petRec(snap, p1);
  if (fragile && fragile.alive && fragile.badge === "sticker" && Math.round(fragile.energy) === 1 && Math.round(fragile.hp) === 1 && (snap.marks[id1] | 0) >= 1 && snap.team.indexOf(p1) < 0) {
    passCheck(results, prefix + "-legacy-bench-1-1-survives", { fragile, team: snap.team, mark: snap.marks[id1] });
  } else {
    failCheck(results, prefix + "-legacy-bench-1-1-survives", { fragile, team: snap.team, mark: snap.marks[id1] });
  }
  const keysNow = snap.keys || [];
  const renamed = keysNow.filter((k) => /team42|merged|xiaolong-v42|alpha-hum-v42/.test(k));
  if (!renamed.length && keysNow.indexOf(game.tripKey) >= 0 && keysNow.indexOf(game.careKey) >= 0) {
    passCheck(results, prefix + "-no-renamed-saves", keysNow.filter((k) => k.indexOf(game.id === "karson" ? "xiaolong" : "alpha-hum") >= 0));
  } else {
    failCheck(results, prefix + "-no-renamed-saves", { keysNow, renamed });
  }

  await seedFixture(page, game, {
    team: [p0, p1],
    ownedIds: [id0, id1],
    pets: {
      [p0]: { energy: 66, hp: 66 },
      [p1]: { energy: 55, hp: 55 },
    },
    food: 3,
    heroId: p0,
  });
  await reloadGame(page, origin, game);
  snap = await snapshot(page, game);
  if (snap.team.indexOf(p0) < 0) passCheck(results, prefix + "-hero-off-team", { team: snap.team, heroId: snap.heroId });
  else failCheck(results, prefix + "-hero-off-team", { team: snap.team, heroId: snap.heroId });

  await openAlbum(page);
  const undo = page.locator("#pzPrizeModal [data-pz-undo]").first();
  if ((await undo.count()) > 0) passCheck(results, prefix + "-album-retract-kept", true);
  else failCheck(results, prefix + "-album-retract-kept", false);
  await shot(page, outDir, prefix + "-album-grid.jpg", results);
  const albumLand = await layoutBox(page, "#pzPrizeModal .pz-panel");
  if (layoutOk(albumLand)) passCheck(results, prefix + "-album-layout-land", albumLand);
  else failCheck(results, prefix + "-album-layout-land", albumLand);
  await closeOverlays(page);

  await openHouse(page);
  const houseLand = await layoutBox(page, "#careModal .careSheet");
  if (layoutOk(houseLand)) passCheck(results, prefix + "-house-layout-land", houseLand);
  else failCheck(results, prefix + "-house-layout-land", houseLand);
  await page.setViewportSize(IPAD_PORT);
  await page.waitForTimeout(280);
  const housePort = await layoutBox(page, "#careModal .careSheet");
  await shot(page, outDir, prefix + "-house-portrait.jpg", results);
  if (layoutOk(housePort)) passCheck(results, prefix + "-house-layout-portrait", housePort);
  else failCheck(results, prefix + "-house-layout-portrait", housePort);
  await closeHouse(page);
  await openAlbum(page);
  const albumPort = await layoutBox(page, "#pzPrizeModal .pz-panel");
  if (layoutOk(albumPort)) passCheck(results, prefix + "-album-layout-portrait", albumPort);
  else failCheck(results, prefix + "-album-layout-portrait", albumPort);
  await page.setViewportSize(IPAD_LAND);
  await page.waitForTimeout(200);
  await closeOverlays(page);

  const liveStale = visibleStale(await pageText(page));
  if (!liveStale.length) passCheck(results, prefix + "-live-no-stale", true);
  else failCheck(results, prefix + "-live-no-stale", liveStale);

  await closeHouse(page).catch(() => {});
  await closeOverlays(page);
  let busyOpened = false;
  try {
    if (game.id === "karson") {
      await tapOpenSpot(page);
      busyOpened = await waitAsk(page, WALK_MS);
    } else {
      await tapOpenSpot(page);
      await waitCloze(page, WALK_MS);
      busyOpened = true;
    }
  } catch (e) {
    busyOpened = false;
  }
  if (busyOpened) passCheck(results, prefix + "-no-stale-busy-after-close", true);
  else failCheck(results, prefix + "-no-stale-busy-after-close", false);

  snap = await snapshot(page, game);
  let crossOk = true;
  const cross = {};
  game.otherKeys.forEach((k) => {
    const want = JSON.stringify({ sentinel: game.id + "-keep", k });
    cross[k] = snap.other[k];
    if (String(snap.other[k] || "") !== want) crossOk = false;
  });
  if (crossOk) passCheck(results, prefix + "-no-crossover", true);
  else failCheck(results, prefix + "-no-crossover", cross);

  if (cons.length) failCheck(results, prefix + "-console", cons.slice(0, 8));
  else passCheck(results, prefix + "-console", { errors: 0, externalDns: (cons.dns || []).slice(0, 4) });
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
        "node tests/team-flow.cjs --out <folder>",
        "  --workspace <repo>   default: repo root",
        "  --suite karson|alpha|all",
        "Serves workspace on 127.0.0.1. Writes JPEG + JSON into --out.",
      ].join("\n")
    );
    return;
  }

  const workspace = path.resolve(arg("--workspace", path.join(__dirname, "..")));
  const out = path.resolve(arg("--out", path.join(process.env.TEMP || os.tmpdir(), "team42")));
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
      'node tests/team-flow.cjs --workspace "' +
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
    "alpha-humanities/cloze.js",
    "alpha-humanities/questions.js",
    "Karson_Learn.html",
    "Alpha_Learn.html",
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
      summary.suites.karson = await runSuite("karson", (page, orig, dir, results) => runGame(page, orig, dir, results, GAMES.karson, bank), out, origin);
    }
    if (suite === "all" || suite === "alpha") {
      summary.suites.alpha = await runSuite("alpha", (page, orig, dir, results) => runGame(page, orig, dir, results, GAMES.alpha, bank), out, origin);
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
