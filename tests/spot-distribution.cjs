"use strict";

/**
 * TEMP regression: encounter spot distribution for Karson + Alpha adventures.
 * Run from repo root:
 *   node %TEMP%\adv39\spot-distribution.cjs
 *
 * Extracts the live world script and calls the real buildGraph.
 * No browser. No repo writes.
 *
 * Desired placement:
 *   randomized incl. centre, some near spawn, corners not clumped,
 *   stable on return, varies by batch.
 * Geometry is measured, not over-constrained.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = process.cwd();
const GAMES = [
  { id: "karson", html: path.join(ROOT, "word-adventure", "index.html") },
  { id: "alpha", html: path.join(ROOT, "alpha-humanities", "index.html") }
];
const LANDS = 11;
const VIEWS = [
  { id: "ipad-land", W: 1024, H: 768 },
  { id: "ipad-port", W: 768, H: 1024 }
];
const BATCHES = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
  [40, 3, 18, 7, 22, 1, 30, 11, 9, 25, 6, 14],
  [8, 8, 2, 19, 4, 27, 5, 16, 33, 10, 21, 0],
  [50, 51, 52, 53, 54, 55, 56, 57],
  [90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101]
];

const fails = [];
const notes = [];

function fail(name, detail) {
  fails.push(name + (detail ? " :: " + detail : ""));
}
function note(s) { notes.push(s); }

function extractScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (/\bsrc\s*=/.test(m[1] || "")) continue;
    out.push(m[2]);
  }
  return out;
}

function makeEl(id) {
  return {
    id: id || "",
    hidden: false,
    textContent: "",
    innerHTML: "",
    className: "",
    style: {},
    children: [],
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
    setAttribute() {},
    getAttribute() { return null; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  };
}

function makeCtx() {
  const noop = function () {};
  return new Proxy({
    canvas: null, fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
    font: "", textAlign: "", textBaseline: ""
  }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "measureText") return () => ({ width: 8 });
      if (k === "createLinearGradient" || k === "createRadialGradient") {
        return () => ({ addColorStop: noop });
      }
      if (k === "getImageData") {
        return (x, y, w, h) => ({
          data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)),
          width: w | 0, height: h | 0
        });
      }
      if (k === "createImageData") {
        return (w, h) => ({
          data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)),
          width: w | 0, height: h | 0
        });
      }
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

function makeCanvas() {
  const canvas = makeEl("map");
  canvas.width = 800;
  canvas.height = 600;
  canvas.clientWidth = 800;
  canvas.clientHeight = 600;
  canvas.parentElement = makeEl("stage");
  canvas.getContext = function () { return makeCtx(); };
  return canvas;
}

function loadWorld(htmlPath) {
  const html = fs.readFileSync(htmlPath, "utf8");
  const scripts = extractScripts(html);
  const worldSrc = scripts.find((s) => s.indexOf("function buildGraph") >= 0);
  if (!worldSrc) throw new Error("no buildGraph script in " + htmlPath);
  if (worldSrc.indexOf("root.World = {") < 0) throw new Error("no World export in " + htmlPath);

  const injected = worldSrc.replace(
    "root.World = {",
    "root.__spotTest = { buildGraph: buildGraph, iconSize: iconSize, signPos: signPos, setSize: function (W, H) { S.cssW = W; S.cssH = H; }, nets: NETS, S: S };\n  root.World = {"
  );

  const canvas = makeCanvas();
  const document = {
    readyState: "complete",
    hidden: false,
    body: makeEl("body"),
    documentElement: makeEl("html"),
    getElementById(id) { return id === "map" ? canvas : makeEl(id); },
    createElement(tag) {
      if (String(tag).toLowerCase() === "canvas") return makeCanvas();
      return makeEl(tag);
    },
    addEventListener() {},
    removeEventListener() {}
  };

  const sandbox = {
    console, Date, Math, JSON, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, undefined,
    Array, Object, String, Number, Boolean, RegExp, Error, TypeError, Promise, Map, Set,
    Uint8Array, Uint8ClampedArray, ArrayBuffer,
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    requestAnimationFrame() { return 1; },
    cancelAnimationFrame() {},
    performance: { now: () => Date.now() },
    devicePixelRatio: 1,
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    document,
    Image: function () { this.complete = false; this.naturalWidth = 0; },
    matchMedia() { return { matches: false, addListener() {}, addEventListener() {} }; },
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle() { return {}; }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(injected, sandbox, { filename: path.basename(htmlPath) + ":world" });
  if (!sandbox.__spotTest || typeof sandbox.__spotTest.buildGraph !== "function") {
    throw new Error("failed to expose buildGraph from " + htmlPath);
  }
  return sandbox.__spotTest;
}

function hypot(dx, dy) { return Math.sqrt(dx * dx + dy * dy); }

function uniqueBatch(batch) {
  const seen = {};
  const out = [];
  for (let i = 0; i < batch.length && out.length < 12; i++) {
    const id = batch[i] | 0;
    if (seen[id]) continue;
    seen[id] = 1;
    out.push(id);
  }
  return out;
}

function layoutKey(spots) {
  return spots.map((p) => p.x.toFixed(1) + "," + p.y.toFixed(1)).join("|");
}

function circleHitsRect(x, y, r, left, right, top, bot) {
  const cx = Math.max(left, Math.min(x, right));
  const cy = Math.max(top, Math.min(y, bot));
  const dx = x - cx, dy = y - cy;
  return dx * dx + dy * dy < r * r;
}

function measureGraph(api, level, W, H, batch) {
  api.setSize(W, H);
  const g = api.buildGraph(level, W, H, batch);
  const icon = api.iconSize();
  const ringNeed = icon + 6;
  const spots = [];
  for (let i = 0; i < g.spots.length; i++) {
    const n = g.nodes[g.spots[i]];
    spots.push({ id: g.batch[i] | 0, x: n.x, y: n.y, nx: n.nx, ny: n.ny });
  }
  const spawnN = g.nodes[g.spawn] || g.nodes[0];
  const spawn = { x: spawnN.x, y: spawnN.y, i: g.spawn };

  const xThird0 = W / 3, xThird1 = (2 * W) / 3;
  let centre = 0, left = 0, right = 0;
  let offscreen = 0, signHits = 0, heroHits = 0;
  let minPair = Infinity;
  let closestHero = Infinity;
  const cornerR = Math.min(W, H) * 0.22;
  const corners = [0, 0, 0, 0];
  const cornerPts = [
    { x: 0, y: 0 }, { x: W, y: 0 }, { x: 0, y: H }, { x: W, y: H }
  ];

  const signs = [];
  if (level > 0 && g.nodes[0]) signs.push(api.signPos(g.nodes[0], true, W, H));
  if (level < 10 && g.nodes[1]) signs.push(api.signPos(g.nodes[1], false, W, H));
  const heroD = Math.max(62, Math.min(96, Math.min(W, H) * 0.109)) * 1.06 * 1.5;

  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    if (s.x >= xThird0 && s.x <= xThird1) centre++;
    if (s.x < W * 0.28) left++;
    if (s.x > W * 0.72) right++;
    const pad = icon * 0.5;
    if (s.x < pad || s.x > W - pad || s.y < pad || s.y > H - pad) offscreen++;
    const dHero = hypot(s.x - spawn.x, s.y - spawn.y);
    if (dHero < closestHero) closestHero = dHero;
    const spotRingR = (s.id === 33 ? icon * 1.26 : icon) * 0.5 + 3;
    if (dHero + 1e-6 < heroD * 0.5 + spotRingR + 10) heroHits++;
    for (let c = 0; c < 4; c++) {
      if (hypot(s.x - cornerPts[c].x, s.y - cornerPts[c].y) <= cornerR) corners[c]++;
    }
    for (let k = 0; k < signs.length; k++) {
      const sp = signs[k];
      if (circleHitsRect(s.x, s.y, spotRingR, sp.x - 50, sp.x + 50, sp.y - 32, sp.y + 30)) signHits++;
    }
    for (let j = i + 1; j < spots.length; j++) {
      const d = hypot(s.x - spots[j].x, s.y - spots[j].y);
      if (d < minPair) minPair = d;
    }
  }

  const nets = api.nets[level];
  const nShow = Math.min(12, uniqueBatch(batch).length);
  let oldCentre = 0;
  const boxM = Math.max(28, Math.min(W, H) * 0.055);
  const x0 = boxM, x1 = W - boxM;
  for (let i = 0; i < nShow; i++) {
    const nx = nets.s[i][0];
    const x = x0 + nx * (x1 - x0);
    if (x >= xThird0 && x <= xThird1) oldCentre++;
  }

  return {
    spots, spawn, icon, ringNeed, nShow,
    centre, left, right, oldCentre,
    closestHero, minPair: spots.length > 1 ? minPair : Infinity,
    corners, maxCorner: Math.max.apply(null, corners),
    offscreen, signHits, heroHits,
    key: layoutKey(spots)
  };
}

function pct(n, d) {
  if (!d) return "0.0";
  return (100 * n / d).toFixed(1);
}

function mean(arr) {
  if (!arr.length) return 0;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

function runGame(game) {
  const api = loadWorld(game.html);
  const rows = [];
  let spotN = 0, centreN = 0, oldCentreN = 0, leftN = 0, rightN = 0;
  let offN = 0, signN = 0, heroN = 0, spaceFail = 0, maps = 0;
  let nearSpawnMaps = 0, clumpMaps = 0;
  let stableOk = 0, stableN = 0;
  const closest = [];
  const minPairs = [];
  const centreShares = [];
  const oldCentreShares = [];
  const batchUnique = [];

  for (let v = 0; v < VIEWS.length; v++) {
    const view = VIEWS[v];
    for (let level = 0; level < LANDS; level++) {
      const keys = [];
      for (let b = 0; b < BATCHES.length; b++) {
        const batch = uniqueBatch(BATCHES[b]);
        const m = measureGraph(api, level, view.W, view.H, batch);
        const again = measureGraph(api, level, view.W, view.H, batch);
        maps++;
        stableN++;
        if (m.key === again.key) stableOk++;
        else fail(game.id + " revisit", view.id + " land" + level + " batch" + b);

        spotN += m.nShow;
        centreN += m.centre;
        oldCentreN += m.oldCentre;
        leftN += m.left;
        rightN += m.right;
        offN += m.offscreen;
        signN += m.signHits;
        heroN += m.heroHits;
        if (m.minPair + 1e-6 < m.ringNeed) spaceFail++;
        if (m.closestHero <= m.icon * 2.4) nearSpawnMaps++;
        if (m.maxCorner >= 4) clumpMaps++;
        closest.push(m.closestHero);
        minPairs.push(m.minPair);
        centreShares.push(m.nShow ? m.centre / m.nShow : 0);
        oldCentreShares.push(m.nShow ? m.oldCentre / m.nShow : 0);
        keys.push(m.key);
        rows.push({
          view: view.id, level, batch: b, n: m.nShow,
          centre: m.centre, oldCentre: m.oldCentre,
          closest: +m.closestHero.toFixed(1),
          minPair: +m.minPair.toFixed(1),
          ringNeed: +m.ringNeed.toFixed(1),
          maxCorner: m.maxCorner,
          off: m.offscreen, signs: m.signHits, hero: m.heroHits
        });
      }
      const uniq12 = {};
      for (let b = 0; b < BATCHES.length; b++) {
        if (uniqueBatch(BATCHES[b]).length < 12) continue;
        uniq12[keys[b]] = 1;
      }
      batchUnique.push(Object.keys(uniq12).length);
    }
  }

  const uniqMean = mean(batchUnique);
  const centreShare = spotN ? centreN / spotN : 0;
  const oldShare = spotN ? oldCentreN / spotN : 0;

  console.log("\n== " + game.id + " ==");
  console.log("maps", maps, "spots", spotN, "views", VIEWS.map((x) => x.id + " " + x.W + "x" + x.H).join(", "));
  console.log("central-third x share  now", pct(centreN, spotN) + "%", " old-NETS", pct(oldCentreN, spotN) + "%",
    " mean-map", (100 * mean(centreShares)).toFixed(1) + "%");
  console.log("side share  left<28%W", pct(leftN, spotN) + "%", " right>72%W", pct(rightN, spotN) + "%");
  console.log("closest-to-spawn px  min", Math.min.apply(null, closest).toFixed(1),
    " mean", mean(closest).toFixed(1), " max", Math.max.apply(null, closest).toFixed(1),
    " maps-with-near(<=2.4*icon)", nearSpawnMaps + "/" + maps);
  console.log("min pair spacing px  min", Math.min.apply(null, minPairs).toFixed(1),
    " mean", mean(minPairs).toFixed(1),
    " maps below icon+6", spaceFail + "/" + maps);
  console.log("corner clump (any corner>=4)", clumpMaps + "/" + maps);
  console.log("offscreen spots", offN, " sign overlaps", signN, " hero overlaps", heroN);
  console.log("revisit stable", stableOk + "/" + stableN);
  console.log("unique 12-spot layouts per land/view across same-size batches  mean", uniqMean.toFixed(2),
    " min", Math.min.apply(null, batchUnique), " max", Math.max.apply(null, batchUnique));

  if (centreShare < 0.12) {
    fail(game.id + " centre", "central-third share " + pct(centreN, spotN) + "% (old " + pct(oldCentreN, spotN) + "%); want randomized centre coverage");
  }
  if (uniqMean < 2) {
    fail(game.id + " batch-vary", "12-spot layouts ignore batch ids; unique mean " + uniqMean.toFixed(2));
  }
  if (stableOk !== stableN) fail(game.id + " stable", stableOk + "/" + stableN);
  if (offN) fail(game.id + " offscreen", String(offN));
  if (signN) fail(game.id + " signs", String(signN));
  if (heroN) fail(game.id + " hero", String(heroN));
  if (spaceFail) fail(game.id + " ring-spacing", spaceFail + "/" + maps);
  if (clumpMaps > maps * 0.35) fail(game.id + " corner-clump", clumpMaps + "/" + maps);

  return {
    game: game.id, maps, spotN, centreShare, oldShare, uniqMean,
    nearSpawnMaps, clumpMaps, spaceFail, offN, signN, stableOk, stableN,
    closestMean: mean(closest), minPairMin: Math.min.apply(null, minPairs),
    rows
  };
}

// Verify English tap targets on actual Chinese maps, including narrow phones.
function checkEnglishLayout() {
  const api = loadWorld(GAMES[0].html);
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT,"word-adventure","english-encounter.js"),"utf8"), sandbox);
  const en = sandbox.window.KarsonEnglishEncounter;
  const sizes = [[1024,705],[768,955],[390,755],[844,322],[375,572],[320,473],[667,292],[568,235]];
  let checked = 0;
  for (const [w,h] of sizes) for (let level=0;level<LANDS;level++) for (const batch of BATCHES) {
    api.setSize(w,h);
    const g = api.buildGraph(level,w,h,batch), size = api.iconSize(), signs = [];
    const original = JSON.stringify([g.spots,g.batch,g.edges]);
    if (level) signs.push(api.signPos(g.nodes[0],true,w,h));
    if (level<10) signs.push(api.signPos(g.nodes[1],false,w,h));
    en.layout(g,"key",w,h,size,signs,399);
    if (JSON.stringify([g.spots,g.batch,g.edges]) !== original) fail("English changed Chinese batch or edges");
    if (g.englishSpots.length !== 3) fail("English count");
    for (const e of g.englishSpots) {
      const hit = (n,r,dy=0) => Math.hypot(e.x-n.x,e.y+dy-n.y)<=r;
      const tag = w+"x"+h+" land "+level+" "+e.id;
      if (g.spots.some(i=>hit(g.nodes[i],size*.52)) || signs.some(n=>hit(n,52,12)) ||
          hit(g.nodes[0],28) || hit(g.nodes[1],28) ||
          g.englishSpots.some(other=>other!==e && hit(other,other.size*.57))) fail("blocked EN tap",tag);
      if (e.x>w-66 && e.y+e.size*.43>h-40) fail("version covers EN",tag);
      checked++;
    }
  }
  note("Checked "+checked+" independent English tap targets.");
}

function main() {
  const t0 = Date.now();
  if (!fs.existsSync(GAMES[0].html) || !fs.existsSync(GAMES[1].html)) {
    console.error("Run from repo root. Missing word-adventure/index.html or alpha-humanities/index.html");
    process.exit(2);
  }
  note("Assumptions: iPad 1024x768 landscape and 768x1024 portrait; 11 lands; 6 batches (12/12/12/11/8/12 unique ids). Batch-vary uses only 12-spot batches so nShow is not mistaken for shuffle.");
  note("Centre = x in [W/3, 2W/3]. Old baseline = current NETS.s after padBox.");
  note("Near spawn reported at <=2.4*iconSize; not a hard per-map requirement.");
  note("Ring spacing iconSize+6 measured; old maps may already pass.");
  note("Sign overlap uses live signPos board 100x30 vs ring radius iconSize*0.5+3.");
  note("Hero overlap fails when a ring is closer than heroDrawSize/2 + ring radius + 10px.");
  note("Placement uses scatterSpots; old-NETS centre share is the previous side-heavy baseline.");

  checkEnglishLayout();
  const reports = GAMES.map(runGame);
  const karson = reports[0], alpha = reports[1];
  let mismatch = 0;
  const n = Math.min(karson.rows.length, alpha.rows.length);
  for (let i = 0; i < n; i++) {
    const a = karson.rows[i], b = alpha.rows[i];
    if (a.centre !== b.centre || a.minPair !== b.minPair || a.closest !== b.closest || a.hero !== b.hero || a.signs !== b.signs) mismatch++;
  }
  console.log("\n== shared ==");
  console.log("Karson vs Alpha metric mismatches", mismatch + "/" + n);
  if (mismatch) fail("shared-layout", mismatch + " maps differ");

  console.log("\n== notes ==");
  notes.forEach((s) => console.log("- " + s));
  console.log("elapsed_ms", Date.now() - t0);

  if (fails.length) {
    console.log("\nFAIL", fails.length);
    fails.forEach((f) => console.log(" -", f));
    process.exitCode = 1;
  } else {
    console.log("\nPASS");
  }
}

main();
