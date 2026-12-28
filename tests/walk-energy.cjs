"use strict";

/**
 * Isolated VM regression: walking-tap energy for both adventure games.
 * Real WORDS / Trip / World / Care from built HTML. Fake Date / localStorage.
 * Pointer inputs go through mounted World.onTap. No browser, no real saves.
 *
 *   node tests/walk-energy.cjs
 *
 * Rule: from one monster encounter until the next, the first 3 accepted new
 * walking destinations are free; from the 4th (including arrival) each current
 * teammate loses 5 energy. Empty team is free. Reset only on a real unlocked
 * monster encounter. walkTaps is an optional Care save field clamped 0..3.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const nodeCrypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const FREE = 3;
const COST = 5;
const EPS = 0.75;
const CLOCK0 = new Date(2026, 5, 1, 10, 0, 0, 0).getTime();
const HOUR = 3600000;

const GAMES = [
  {
    id: "karson",
    rel: path.join("word-adventure", "index.html"),
    tripKey: "xiaolong-v36",
    careKey: "xiaolong-v36-care"
  },
  {
    id: "alpha",
    rel: path.join("alpha-humanities", "index.html"),
    tripKey: "alpha-hum-v36",
    careKey: "alpha-hum-v36-care",
    extra: [
      path.join("alpha-humanities", "questions.js"),
      path.join("alpha-humanities", "game.js")
    ]
  }
];

const fails = [];

function fail(name, detail) {
  fails.push(name + (detail ? " :: " + detail : ""));
  console.log("FAIL", name, detail || "");
}
function pass(name, detail) {
  console.log("PASS", name, detail || "");
}
function check(name, ok, detail) {
  if (ok) pass(name, detail);
  else fail(name, detail);
  return !!ok;
}
function note(s) {
  console.log("NOTE", s);
}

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
function pickScript(html, needle) {
  const hit = extractScripts(html).find((s) => s.indexOf(needle) >= 0);
  if (!hit) throw new Error("missing script: " + needle);
  return hit;
}

function makeStorage(seed) {
  const map = new Map(seed ? Object.entries(seed) : []);
  const writes = [];
  return {
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) {
      writes.push(String(k));
      map.set(String(k), String(v));
    },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
    key(i) { return Array.from(map.keys())[i] || null; },
    get length() { return map.size; },
    dump() {
      const o = {};
      map.forEach((v, k) => { o[k] = v; });
      return o;
    },
    writes() { return writes.slice(); },
    resetWrites() { writes.length = 0; }
  };
}

function makeDate(nowFn) {
  const RealDate = Date;
  function FakeDate() {
    if (!(this instanceof FakeDate)) return new RealDate(nowFn()).toString();
    if (arguments.length === 0) return new RealDate(nowFn());
    const args = [null].concat(Array.prototype.slice.call(arguments));
    return new (Function.prototype.bind.apply(RealDate, args))();
  }
  FakeDate.now = nowFn;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  FakeDate.prototype = RealDate.prototype;
  return FakeDate;
}

function near(a, b, eps) {
  return Math.abs(Number(a) - Number(b)) <= (eps == null ? EPS : eps);
}
function hypot(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}
function parseJson(storage, key) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}
function petRec(st, pet) {
  if (!st || !st.pets) return null;
  return st.pets[pet] || st.pets[String(pet)] || null;
}
function walkTapsOf(st) {
  if (!st || st.walkTaps == null || st.walkTaps === "") return 0;
  const n = Number(st.walkTaps);
  if (!isFinite(n)) return 0;
  return Math.max(0, Math.min(FREE, n | 0));
}

function makeCtx() {
  const noop = function () {};
  const ctx = {
    canvas: null,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    font: "",
    textAlign: "",
    lineCap: "",
    lineJoin: "",
    save: noop, restore: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, rect: noop,
    fill: noop, stroke: noop, clip: noop, fillRect: noop, strokeRect: noop, clearRect: noop,
    drawImage: noop, fillText: noop, strokeText: noop, translate: noop,
    scale: noop, rotate: noop, setTransform: noop, setLineDash: noop,
    quadraticCurveTo: noop, bezierCurveTo: noop, measureText() { return { width: 8 }; },
    createLinearGradient() { return { addColorStop: noop }; },
    createRadialGradient() { return { addColorStop: noop }; },
    getImageData() { return { data: new Uint8ClampedArray(4) }; },
    putImageData: noop
  };
  return new Proxy(ctx, {
    get(t, p) {
      if (p in t) return t[p];
      if (typeof p === "string") return noop;
      return undefined;
    }
  });
}

function makeDom() {
  const byId = Object.create(null);
  function El(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.parentElement = null;
    this.style = {
      setProperty(k, v) { this[k] = String(v); },
      getPropertyValue(k) { return this[k] || ""; }
    };
    this.attributes = {};
    this.className = "";
    this.id = "";
    this.textContent = "";
    this.width = 800;
    this.height = 600;
    this.clientWidth = 800;
    this.clientHeight = 600;
    this._listeners = {};
    const self = this;
    this.classList = {
      add(c) {
        const set = new Set(String(self.className || "").split(/\s+/).filter(Boolean));
        set.add(c);
        self.className = Array.from(set).join(" ");
      },
      remove(c) {
        self.className = String(self.className || "").split(/\s+/).filter((x) => x && x !== c).join(" ");
      },
      contains(c) { return String(self.className || "").split(/\s+/).indexOf(c) >= 0; },
      toggle(c, on) {
        if (on === true) this.add(c);
        else if (on === false) this.remove(c);
        else if (this.contains(c)) this.remove(c);
        else this.add(c);
      }
    };
  }
  El.prototype.setAttribute = function (k, v) {
    this.attributes[k] = String(v);
    if (k === "id") { this.id = String(v); byId[this.id] = this; }
  };
  El.prototype.getAttribute = function (k) {
    if (k === "id") return this.id || null;
    return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
  };
  El.prototype.appendChild = function (c) {
    c.parentNode = this;
    c.parentElement = this;
    this.children.push(c);
    if (c.id) byId[c.id] = c;
    return c;
  };
  El.prototype.addEventListener = function (type, fn) {
    (this._listeners[type] || (this._listeners[type] = [])).push(fn);
  };
  El.prototype.removeEventListener = function () {};
  El.prototype.getBoundingClientRect = function () {
    return { left: 0, top: 0, width: 800, height: 600 };
  };
  El.prototype.getContext = function () { return makeCtx(); };
  const document = {
    readyState: "complete",
    hidden: false,
    body: new El("body"),
    documentElement: new El("html"),
    head: new El("head"),
    getElementById(id) {
      if (!byId[id]) {
        const el = new El("div");
        el.id = id;
        byId[id] = el;
      }
      return byId[id];
    },
    createElement(tag) { return new El(tag); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {}
  };
  document.body.id = "body";
  byId.body = document.body;
  document.documentElement.id = "html";
  byId.html = document.documentElement;
  const toast = document.getElementById("toast");
  toast.id = "toast";
  return { document, byId, El };
}

function petAlive(energy) {
  return { alive: true, seen: true, energy: energy == null ? 100 : energy, hp: 100, badge: "", gone: "", fleeRoll: null, hp0: null };
}

function wordIdsForPets(words, pets) {
  const out = [];
  const seen = {};
  for (let p = 0; p < pets.length; p++) {
    const want = pets[p] | 0;
    for (let i = 0; i < words.length; i++) {
      if ((words[i].pet | 0) === want && !seen[i]) {
        seen[i] = 1;
        out.push(i);
        break;
      }
    }
  }
  return out;
}

function makeTripSeed(words, team) {
  const n = words.length;
  const marks = Array(n).fill(0);
  wordIdsForPets(words, [0, 1, 2, 3, 6]).forEach((id) => { marks[id] = 1; });
  return {
    mode: "easy",
    level: 0,
    wave: 1,
    round: 1,
    marks,
    words: words.map((w) => String(w.word || "")),
    team: (team || []).slice(),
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
    areas: {}
  };
}

function makeCareSeed(opts) {
  opts = opts || {};
  const energy = opts.energy == null ? 100 : opts.energy;
  const pets = {};
  [0, 1, 2, 3, 6].forEach((p) => { pets[p] = petAlive(energy); });
  const seed = {
    food: opts.food == null ? 20 : opts.food,
    pets,
    bag: [],
    lastTick: opts.lastTick == null ? CLOCK0 : opts.lastTick,
    seeded: true,
    heroId: opts.heroId == null ? 6 : opts.heroId,
    swaps: 0,
    careV: 3,
    left: []
  };
  if (opts.walkTaps != null) seed.walkTaps = opts.walkTaps;
  return seed;
}

function loadWordsOnly(game) {
  const html = fs.readFileSync(path.join(ROOT, game.rel), "utf8");
  const sandbox = {
    console, Date, Math, JSON, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, undefined,
    Array, Object, String, Number, Boolean, RegExp, Error, TypeError, Promise, Map, Set,
    Uint8Array, Uint8ClampedArray, ArrayBuffer
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  (game.extra || []).forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel, timeout: 8000 });
  });
  vm.runInContext(pickScript(html, "root.WORDS = WORDS"), sandbox, { filename: game.id + "-words.js", timeout: 8000 });
  return sandbox.WORDS || [];
}

function loadGame(game, opts) {
  opts = opts || {};
  const html = fs.readFileSync(path.join(ROOT, game.rel), "utf8");
  const storage = opts.storage || makeStorage(opts.seed);
  const clock = opts.clock || { now: CLOCK0 };
  const FakeDate = makeDate(() => clock.now);
  const math = Object.create(Math);
  math.random = function () { return 0.99; };
  const sessionMap = new Map();
  const sessionStorage = {
    getItem(k) { return sessionMap.has(String(k)) ? sessionMap.get(String(k)) : null; },
    setItem(k, v) { sessionMap.set(String(k), String(v)); },
    removeItem(k) { sessionMap.delete(String(k)); }
  };
  const dom = makeDom();
  let rafCb = null;
  let nowMs = 1000;
  const sandbox = {
    console, Date: FakeDate, Math: math, JSON, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, undefined,
    Array, Object, String, Number, Boolean, RegExp, Error, TypeError, Promise, Map, Set,
    Uint8Array, Uint8ClampedArray, ArrayBuffer,
    crypto: nodeCrypto.webcrypto,
    TextEncoder, TextDecoder,
    btoa: typeof btoa === "function" ? btoa : function (s) { return Buffer.from(s, "binary").toString("base64"); },
    atob: typeof atob === "function" ? atob : function (s) { return Buffer.from(s, "base64").toString("binary"); },
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    requestAnimationFrame(fn) { rafCb = fn; return 1; },
    cancelAnimationFrame() { rafCb = null; },
    performance: { now: () => nowMs },
    devicePixelRatio: 1,
    innerWidth: 800,
    innerHeight: 600,
    localStorage: storage,
    sessionStorage,
    document: dom.document,
    Image: function () { this.complete = false; this.naturalWidth = 0; this.naturalHeight = 0; },
    matchMedia() { return { matches: false, addListener() {}, addEventListener() {} }; },
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle() { return {}; },
    ResizeObserver: function () { this.observe = function () {}; this.disconnect = function () {}; }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  (game.extra || []).forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel, timeout: 8000 });
  });
  vm.runInContext(pickScript(html, "root.WORDS = WORDS"), sandbox, { filename: game.id + "-words.js", timeout: 8000 });
  vm.runInContext(pickScript(html, "root.Trip = Trip"), sandbox, { filename: game.id + "-trip.js", timeout: 8000 });
  vm.runInContext(pickScript(html, "root.World = {"), sandbox, { filename: game.id + "-world.js", timeout: 8000 });
  vm.runInContext(pickScript(html, "root.Care = {"), sandbox, { filename: game.id + "-care.js", timeout: 8000 });

  const canvas = new dom.El("canvas");
  canvas.id = "map";
  const stage = new dom.El("div");
  stage.clientWidth = 800;
  stage.clientHeight = 600;
  stage.appendChild(canvas);
  canvas.parentElement = stage;
  canvas.parentNode = stage;

  const encounters = [];
  const gates = [];
  sandbox.World.mount(canvas, function (id) {
    encounters.push(id | 0);
    sandbox.World.pause(true);
  }, function (delta) {
    gates.push(delta | 0);
  });
  nowMs += 16;
  if (typeof rafCb === "function") rafCb(nowMs);
  nowMs += 50;
  if (typeof rafCb === "function") rafCb(nowMs);

  function firePointer(x, y, extra) {
    extra = extra || {};
    const list = canvas._listeners.pointerdown || [];
    const ev = {
      clientX: x,
      clientY: y,
      pointerType: extra.pointerType || "touch",
      pointerId: extra.pointerId == null ? 1 : extra.pointerId,
      isPrimary: extra.isPrimary !== false,
      button: extra.button == null ? 0 : extra.button,
      preventDefault() {},
      stopPropagation() {},
      changedTouches: extra.changedTouches,
      touches: extra.touches,
      targetTouches: extra.targetTouches
    };
    if (extra.isPrimary === false) ev.isPrimary = false;
    for (let i = 0; i < list.length; i++) list[i](ev);
  }
  function tick(dtMs) {
    nowMs += dtMs == null ? 50 : dtMs;
    if (typeof rafCb === "function") rafCb(nowMs);
  }
  function debug() { return sandbox.World.debug(); }
  function hero() { return debug().hero; }

  return {
    game, html, sandbox, storage, canvas, encounters, gates, clock, document: dom.document,
    World: sandbox.World, Trip: sandbox.Trip, Care: sandbox.Care,
    firePointer, tick, debug, hero,
    toastText() { return String(dom.document.getElementById("toast").textContent || ""); }
  };
}

function bootSeeded(game, opts) {
  opts = opts || {};
  const words = loadWordsOnly(game);
  if (!words.length) throw new Error(game.id + " WORDS empty");
  const team = opts.team == null ? [0, 1, 2] : opts.team.slice();
  const seed = {};
  seed[game.tripKey] = JSON.stringify(makeTripSeed(words, team));
  seed[game.careKey] = JSON.stringify(makeCareSeed(opts.care || {}));
  const g = loadGame(game, { seed, clock: opts.clock });
  if (g.Care && typeof g.Care.tick === "function") g.Care.tick();
  if (g.Trip && typeof g.Trip.setTeam === "function") g.Trip.setTeam(team);
  if (g.World && typeof g.World.refresh === "function") g.World.refresh();
  g.tick(50);
  return g;
}

function reloadGame(game, prev, opts) {
  opts = opts || {};
  const dump = prev.storage.dump();
  const g = loadGame(game, {
    storage: makeStorage(dump),
    clock: prev.clock
  });
  if (g.Care && typeof g.Care.tick === "function") g.Care.tick();
  g.tick(50);
  return g;
}

function careSnap(g) {
  return parseJson(g.storage, g.game.careKey);
}
function energyOf(g, pet) {
  const rec = petRec(careSnap(g), pet);
  return rec ? Number(rec.energy) : null;
}
function hpOf(g, pet) {
  const rec = petRec(careSnap(g), pet);
  return rec ? Number(rec.hp) : null;
}
function foodOf(g) {
  const st = careSnap(g);
  return st ? (st.food | 0) : 0;
}
function teamOf(g) {
  return ((g.Trip && g.Trip.team) || []).map((n) => n | 0);
}

function farEmpty(g, n) {
  const d = g.debug();
  const h = d.hero;
  const spots = d.spots || [];
  const candidates = [
    { x: 90 + (n || 0) * 18, y: 140 },
    { x: 700 - (n || 0) * 16, y: 160 },
    { x: 120, y: 460 - (n || 0) * 12 },
    { x: 680, y: 440 },
    { x: 400, y: 80 + (n || 0) * 10 },
    { x: 240 + (n || 0) * 20, y: 300 }
  ];
  for (let i = 0; i < candidates.length; i++) {
    const p = candidates[i];
    if (hypot(p.x, p.y, h.x, h.y) < 24) continue;
    let hit = false;
    for (let s = 0; s < spots.length; s++) {
      if (hypot(p.x, p.y, spots[s].x, spots[s].y) < 48) { hit = true; break; }
    }
    if (d.prev && hypot(p.x, p.y, d.prev.x, d.prev.y) < 40) hit = true;
    if (d.next && hypot(p.x, p.y, d.next.x, d.next.y) < 40) hit = true;
    if (!hit) return p;
  }
  return { x: Math.max(20, h.x + 50), y: Math.max(20, h.y + 40) };
}

function walkUntilIdle(g, target, maxTicks) {
  maxTicks = maxTicks || 280;
  let last = g.hero();
  let stable = 0;
  for (let i = 0; i < maxTicks; i++) {
    g.tick(50);
    const h = g.hero();
    const moved = hypot(h.x, h.y, last.x, last.y) > 0.2;
    last = h;
    if (target && hypot(h.x, h.y, target.x, target.y) <= 1.2 && !moved) {
      return { arrived: true, ticks: i + 1, hero: h };
    }
    if (!moved) {
      stable += 1;
      if (stable >= 3) {
        return { arrived: !target || hypot(h.x, h.y, target.x, target.y) <= 2.5, ticks: i + 1, hero: h };
      }
    } else stable = 0;
  }
  return { arrived: false, ticks: maxTicks, hero: g.hero() };
}

function acceptedWalk(g, p) {
  const before = { x: g.hero().x, y: g.hero().y };
  g.firePointer(p.x, p.y, { isPrimary: true, pointerId: 1 });
  g.tick(50);
  g.tick(50);
  const after = g.hero();
  const moved = hypot(before.x, before.y, after.x, after.y) > 0.4;
  return { before, after, moved };
}

function teamEnergySnap(g, team) {
  const out = {};
  (team || []).forEach((pet) => { out[pet] = energyOf(g, pet); });
  return out;
}

function teamEnergySame(g, snap) {
  return Object.keys(snap).every((pet) => near(energyOf(g, pet), snap[pet]));
}

function assertInvalidTapIgnored(g, extra, label, destN, team) {
  const beforeTaps = walkTapsOf(careSnap(g));
  const beforeEn = teamEnergySnap(g, team);
  const beforeHero = { x: g.hero().x, y: g.hero().y };
  const p = farEmpty(g, destN);
  const ev = typeof extra === "function" ? extra(p) : extra;
  g.firePointer(p.x, p.y, ev);
  for (let i = 0; i < 6; i++) g.tick(50);
  const afterHero = g.hero();
  const moved = hypot(beforeHero.x, beforeHero.y, afterHero.x, afterHero.y);
  const taps = walkTapsOf(careSnap(g));
  const charged = !teamEnergySame(g, beforeEn);
  check(label + " neither count nor charged nor moving",
    taps === beforeTaps && !charged && moved < 0.3,
    JSON.stringify({
      taps, beforeTaps, moved, charged,
      dest: p, beforeHero, afterHero,
      en: teamEnergySnap(g, team)
    }));
  walkUntilIdle(g);
}

function expectTeamEnergy(g, team, want, label) {
  team.forEach((pet) => {
    const en = energyOf(g, pet);
    check(label + " pet " + pet + " energy " + want, en != null && near(en, want), "en=" + en);
  });
}

function snapshotPets(g, pets) {
  const out = {};
  pets.forEach((p) => {
    out[p] = { energy: energyOf(g, p), hp: hpOf(g, p) };
  });
  return out;
}

async function testGame(game) {
  const prefix = game.id;
  const htmlPath = path.join(ROOT, game.rel);
  const htmlBefore = fs.readFileSync(htmlPath, "utf8");
  const others = [0, 1, 2, 3, 6];

  check(prefix + " Care.parentDeductEnergy still present", htmlBefore.indexOf("parentDeductEnergy: parentDeductEnergy") >= 0);
  check(prefix + " no public walk deduct API in Care export",
    htmlBefore.indexOf("walkDeduct:") < 0 && htmlBefore.indexOf("deductWalkEnergy:") < 0);

  // --- 3-team free then paid ---
  const g = bootSeeded(game, { team: [0, 1, 2], care: { energy: 100, food: 20, heroId: 6 } });
  check(prefix + " World.mount spots", !!(g.debug().spots && g.debug().spots.length), "n=" + ((g.debug().spots || []).length));
  check(prefix + " canvas pointerdown bound", (g.canvas._listeners.pointerdown || []).length === 1);
  check(prefix + " team is 0,1,2", JSON.stringify(teamOf(g)) === JSON.stringify([0, 1, 2]), JSON.stringify(teamOf(g)));
  check(prefix + " old save walkTaps absent reads 0", walkTapsOf(careSnap(g)) === 0, JSON.stringify(careSnap(g) && careSnap(g).walkTaps));
  const food0 = foodOf(g);
  const hp0 = snapshotPets(g, others);
  const marks0 = Array.prototype.slice.call(g.Trip.marks || []);

  for (let i = 1; i <= 3; i++) {
    const p = farEmpty(g, i);
    const walk = acceptedWalk(g, p);
    check(prefix + " free walk " + i + " accepted", walk.moved, JSON.stringify(walk.after));
    walkUntilIdle(g, p);
    expectTeamEnergy(g, [0, 1, 2], 100, prefix + " after free " + i);
    check(prefix + " walkTaps after free " + i, walkTapsOf(careSnap(g)) === i, "walkTaps=" + (careSnap(g) && careSnap(g).walkTaps));
  }
  check(prefix + " first 3 walks free", walkTapsOf(careSnap(g)) === 3);

  const p4 = farEmpty(g, 4);
  const walk4 = acceptedWalk(g, p4);
  check(prefix + " 4th walk accepted", walk4.moved);
  expectTeamEnergy(g, [0, 1, 2], 95, prefix + " 4th paid");
  check(prefix + " 4th walkTaps stays 3", walkTapsOf(careSnap(g)) === 3, "walkTaps=" + (careSnap(g) && careSnap(g).walkTaps));
  check(prefix + " 4th cost feedback", /5|能量|energy/i.test(g.toastText()), "toast=" + g.toastText());
  const tapsAfter4 = walkTapsOf(careSnap(g));
  const enAfter4 = energyOf(g, 0);
  for (let i = 0; i < 12; i++) g.tick(50);
  check(prefix + " animation frames do not count extra", walkTapsOf(careSnap(g)) === tapsAfter4 && near(energyOf(g, 0), enAfter4));
  walkUntilIdle(g, p4);

  const p5 = farEmpty(g, 5);
  const walk5 = acceptedWalk(g, p5);
  check(prefix + " 5th walk accepted", walk5.moved);
  expectTeamEnergy(g, [0, 1, 2], 90, prefix + " 5th paid");
  walkUntilIdle(g, p5);

  check(prefix + " bench pet 3 unchanged", near(energyOf(g, 3), 100), "en=" + energyOf(g, 3));
  check(prefix + " hero pet 6 unchanged", near(energyOf(g, 6), 100), "en=" + energyOf(g, 6));
  check(prefix + " food unchanged after walks", foodOf(g) === food0, "food=" + foodOf(g));
  others.forEach((p) => {
    check(prefix + " pet " + p + " HP unchanged after walks", near(hpOf(g, p), hp0[p].hp), "hp=" + hpOf(g, p));
  });
  check(prefix + " marks unchanged after walks",
    marks0.every((m, i) => (g.Trip.marks[i] | 0) === (m | 0)));

  // persist / reload after debit: no replay charge
  const dumpAfter5 = g.storage.dump();
  const gReload = reloadGame(game, g);
  check(prefix + " reload keeps walkTaps 3", walkTapsOf(careSnap(gReload)) === 3, "walkTaps=" + (careSnap(gReload) && careSnap(gReload).walkTaps));
  expectTeamEnergy(gReload, [0, 1, 2], 90, prefix + " reload no replay");
  gReload.storage.resetWrites();
  const careBeforeIdle = gReload.storage.getItem(game.careKey);
  for (let i = 0; i < 8; i++) gReload.tick(50);
  const careAfterIdle = gReload.storage.getItem(game.careKey);
  const idleParsed = careAfterIdle ? JSON.parse(careAfterIdle) : null;
  check(prefix + " idle reload does not replay walk charge",
    idleParsed && near(petRec(idleParsed, 0).energy, 90) && walkTapsOf(idleParsed) === 3,
    careAfterIdle === careBeforeIdle ? "same save" : "save changed without extra debit");

  const p6 = farEmpty(gReload, 6);
  const walk6 = acceptedWalk(gReload, p6);
  check(prefix + " post-reload 6th walk accepted", walk6.moved);
  expectTeamEnergy(gReload, [0, 1, 2], 85, prefix + " post-reload still paid");
  walkUntilIdle(gReload, p6);

  // reload at quota 3 before any debit
  const gAt3 = bootSeeded(game, { team: [0, 1, 2], care: { energy: 100, walkTaps: 3 } });
  check(prefix + " seeded walkTaps 3", walkTapsOf(careSnap(gAt3)) === 3);
  const pAt3 = farEmpty(gAt3, 1);
  check(prefix + " reload-at-3 walk accepted", acceptedWalk(gAt3, pAt3).moved);
  expectTeamEnergy(gAt3, [0, 1, 2], 95, prefix + " reload-at-3 next walk paid");

  // invalid / locked / pause / duplicate / nonprimary / right click / multi-touch / same-position
  const gIgn = bootSeeded(game, { team: [0, 1, 2] });
  const heroPos = { x: gIgn.hero().x, y: gIgn.hero().y };
  gIgn.firePointer(heroPos.x, heroPos.y);
  gIgn.tick(50);
  check(prefix + " tap current position not counted", walkTapsOf(careSnap(gIgn)) === 0 && near(energyOf(gIgn, 0), 100));

  const pDup = farEmpty(gIgn, 2);
  gIgn.firePointer(pDup.x, pDup.y);
  gIgn.firePointer(pDup.x, pDup.y);
  gIgn.tick(50);
  gIgn.tick(50);
  check(prefix + " rapid duplicate same target counts once", walkTapsOf(careSnap(gIgn)) === 1, "walkTaps=" + (careSnap(gIgn) && careSnap(gIgn).walkTaps));
  walkUntilIdle(gIgn, pDup);

  const pRetargetA = farEmpty(gIgn, 3);
  gIgn.firePointer(pRetargetA.x, pRetargetA.y);
  gIgn.tick(50);
  const pRetargetB = farEmpty(gIgn, 8);
  gIgn.firePointer(pRetargetB.x, pRetargetB.y);
  gIgn.tick(50);
  check(prefix + " mid-walk new destination counts", walkTapsOf(careSnap(gIgn)) === 3, "walkTaps=" + (careSnap(gIgn) && careSnap(gIgn).walkTaps));
  walkUntilIdle(gIgn, pRetargetB);

  const beforePause = walkTapsOf(careSnap(gIgn));
  gIgn.World.pause(true);
  const pPause = farEmpty(gIgn, 4);
  const pausedHero = { x: gIgn.hero().x, y: gIgn.hero().y };
  gIgn.firePointer(pPause.x, pPause.y);
  for (let i = 0; i < 6; i++) gIgn.tick(50);
  check(prefix + " paused tap does not move", hypot(pausedHero.x, pausedHero.y, gIgn.hero().x, gIgn.hero().y) < 0.3);
  check(prefix + " paused tap not counted", walkTapsOf(careSnap(gIgn)) === beforePause);
  gIgn.World.pause(false);
  check(prefix + " unpause does not reset walkTaps", walkTapsOf(careSnap(gIgn)) === beforePause);

  const ignTeam = [0, 1, 2];
  const ignHero0 = { x: gIgn.hero().x, y: gIgn.hero().y };
  assertInvalidTapIgnored(gIgn, { isPrimary: false, pointerId: 2 },
    prefix + " nonprimary pointer", 5, ignTeam);
  assertInvalidTapIgnored(gIgn, { pointerType: "mouse", button: 2, isPrimary: true, pointerId: 1 },
    prefix + " right click", 6, ignTeam);
  assertInvalidTapIgnored(gIgn, { pointerType: "mouse", button: 1, isPrimary: true, pointerId: 1 },
    prefix + " middle click", 7, ignTeam);
  assertInvalidTapIgnored(gIgn, (p) => ({
    pointerType: "touch",
    isPrimary: true,
    pointerId: 1,
    touches: [
      { clientX: p.x, clientY: p.y },
      { clientX: p.x + 24, clientY: p.y + 18 }
    ]
  }), prefix + " multi-touch", 8, ignTeam);
  assertInvalidTapIgnored(gIgn, (p) => ({
    pointerType: "touch",
    isPrimary: true,
    pointerId: 1,
    targetTouches: [
      { clientX: p.x, clientY: p.y },
      { clientX: p.x + 20, clientY: p.y + 16 }
    ]
  }), prefix + " multi targetTouches", 9, ignTeam);
  check(prefix + " all invalid taps neither count nor charged nor moving",
    walkTapsOf(careSnap(gIgn)) === 3 &&
    near(energyOf(gIgn, 0), 100) && near(energyOf(gIgn, 1), 100) && near(energyOf(gIgn, 2), 100) &&
    hypot(ignHero0.x, ignHero0.y, gIgn.hero().x, gIgn.hero().y) < 0.3,
    "walkTaps=" + (careSnap(gIgn) && careSnap(gIgn).walkTaps) +
    " en=" + JSON.stringify(teamEnergySnap(gIgn, ignTeam)) +
    " hero=" + JSON.stringify(gIgn.hero()) + " from=" + JSON.stringify(ignHero0));

  const openLock = (gIgn.debug().spots || []).find((s) => s.outcome !== "win" && s.outcome !== "miss");
  const lockId = openLock && openLock.id;
  if (lockId != null && gIgn.Trip && typeof gIgn.Trip.judge === "function") {
    const judged = gIgn.Trip.judge(lockId, false);
    gIgn.World.refresh();
    gIgn.tick(50);
    const lockedSpot = (gIgn.debug().spots || []).find((s) => (s.id | 0) === (lockId | 0)) || openLock;
    const beforeLock = walkTapsOf(careSnap(gIgn));
    const lockHero = { x: gIgn.hero().x, y: gIgn.hero().y };
    const encLock = gIgn.encounters.length;
    gIgn.firePointer(lockedSpot.x, lockedSpot.y);
    for (let i = 0; i < 8; i++) gIgn.tick(50);
    check(prefix + " locked spot tap rejected",
      judged && gIgn.Trip.outcome(lockId) === "miss" &&
      hypot(lockHero.x, lockHero.y, gIgn.hero().x, gIgn.hero().y) < 0.5 &&
      gIgn.encounters.length === encLock,
      JSON.stringify({ judged: !!judged, outcome: gIgn.Trip.outcome(lockId), hero: gIgn.hero(), lockHero }));
    check(prefix + " locked tap not counted", walkTapsOf(careSnap(gIgn)) === beforeLock);
  } else {
    fail(prefix + " locked spot setup", "no open spot or Trip.judge");
  }

  const beforeRefresh = walkTapsOf(careSnap(gIgn));
  gIgn.World.refresh();
  gIgn.tick(50);
  check(prefix + " map refresh does not reset walkTaps", walkTapsOf(careSnap(gIgn)) === beforeRefresh);

  // gate counts, no reset
  const gGate = bootSeeded(game, { team: [0], care: { energy: 100, walkTaps: 3 } });
  const next = gGate.debug().next;
  check(prefix + " next gate present", !!(next && (next.x || next.y)));
  const gateWalk = acceptedWalk(gGate, next);
  check(prefix + " gate movement accepted", gateWalk.moved, JSON.stringify({ next, hero: gGate.hero() }));
  check(prefix + " gate walk paid at quota 3", near(energyOf(gGate, 0), 95), "en=" + energyOf(gGate, 0));
  walkUntilIdle(gGate, next, 400);
  check(prefix + " gate arrival does not reset walkTaps", walkTapsOf(careSnap(gGate)) === 3, "walkTaps=" + (careSnap(gGate) && careSnap(gGate).walkTaps));

  // 1-team and empty team
  const gOne = bootSeeded(game, { team: [0], care: { energy: 100, walkTaps: 3 } });
  const pOne = farEmpty(gOne, 1);
  check(prefix + " 1-team walk accepted", acceptedWalk(gOne, pOne).moved);
  check(prefix + " 1-team paid 5", near(energyOf(gOne, 0), 95), "en=" + energyOf(gOne, 0));
  check(prefix + " 1-team bench/hero untouched", near(energyOf(gOne, 3), 100) && near(energyOf(gOne, 6), 100));

  const gEmpty = bootSeeded(game, { team: [], care: { energy: 100, walkTaps: 3 } });
  check(prefix + " empty team", teamOf(gEmpty).length === 0, JSON.stringify(teamOf(gEmpty)));
  const pEmpty = farEmpty(gEmpty, 1);
  check(prefix + " empty team walk accepted", acceptedWalk(gEmpty, pEmpty).moved);
  check(prefix + " empty team no energy deduct",
    near(energyOf(gEmpty, 0), 100) && near(energyOf(gEmpty, 1), 100) && near(energyOf(gEmpty, 6), 100));
  check(prefix + " empty team still records quota", walkTapsOf(careSnap(gEmpty)) === 3);

  // current team at tap: join pet 1 after quota, then paid tap charges both
  const gJoin = bootSeeded(game, { team: [0], care: { energy: 100 } });
  for (let i = 1; i <= 3; i++) {
    const p = farEmpty(gJoin, i);
    acceptedWalk(gJoin, p);
    walkUntilIdle(gJoin, p);
  }
  if (gJoin.Care && typeof gJoin.Care.join === "function") gJoin.Care.join(1);
  check(prefix + " joined pet 1 before paid tap", teamOf(gJoin).indexOf(1) >= 0, JSON.stringify(teamOf(gJoin)));
  const pJoin = farEmpty(gJoin, 4);
  acceptedWalk(gJoin, pJoin);
  check(prefix + " paid tap charges current team including new join",
    near(energyOf(gJoin, 0), 95) && near(energyOf(gJoin, 1), 95),
    "e0=" + energyOf(gJoin, 0) + " e1=" + energyOf(gJoin, 1));

  // leave team before paid tap
  const gLeave = bootSeeded(game, { team: [0, 1], care: { energy: 100, walkTaps: 3 } });
  if (gLeave.Care && typeof gLeave.Care.leave === "function") gLeave.Care.leave(1);
  const pLeave = farEmpty(gLeave, 1);
  acceptedWalk(gLeave, pLeave);
  check(prefix + " left teammate not charged", near(energyOf(gLeave, 1), 100), "en=" + energyOf(gLeave, 1));
  check(prefix + " remaining teammate charged", near(energyOf(gLeave, 0), 95), "en=" + energyOf(gLeave, 0));

  // clamp at 0, no immediate HP loss, hunger starts
  const gLow = bootSeeded(game, { team: [0, 1, 2], care: { energy: 3, walkTaps: 3 } });
  const hpLow = hpOf(gLow, 0);
  const pLow = farEmpty(gLow, 1);
  check(prefix + " low energy still walks", acceptedWalk(gLow, pLow).moved);
  check(prefix + " low energy clamps to 0", near(energyOf(gLow, 0), 0) && energyOf(gLow, 0) >= 0, "en=" + energyOf(gLow, 0));
  check(prefix + " clamp does not drop HP immediately", near(hpOf(gLow, 0), hpLow), "hp=" + hpOf(gLow, 0));
  const lowRec = petRec(careSnap(gLow), 0);
  check(prefix + " zero energy starts standard hunger",
    lowRec && typeof lowRec.fleeRoll === "number" && lowRec.fleeRoll >= 0 && lowRec.fleeRoll < 1,
    JSON.stringify(lowRec && { fleeRoll: lowRec.fleeRoll, hp0: lowRec.hp0 }));

  // encounter: 4th arrival paid then reset
  const gEnc = bootSeeded(game, { team: [0, 1, 2], care: { energy: 100 } });
  for (let i = 1; i <= 3; i++) {
    const p = farEmpty(gEnc, i);
    acceptedWalk(gEnc, p);
    walkUntilIdle(gEnc, p);
  }
  const open = (gEnc.debug().spots || []).find((s) => s.outcome !== "win" && s.outcome !== "miss");
  check(prefix + " open monster exists", !!open, JSON.stringify(open));
  if (open) {
    const encBefore = gEnc.encounters.length;
    gEnc.firePointer(open.x, open.y);
    const arrived = walkUntilIdle(gEnc, open, 400);
    check(prefix + " walk to monster triggers onWord", gEnc.encounters.length > encBefore && arrived.arrived !== false,
      JSON.stringify({ encounters: gEnc.encounters.slice(), arrived: arrived.arrived }));
    expectTeamEnergy(gEnc, [0, 1, 2], 95, prefix + " 4th arrival paid");
    check(prefix + " encounter resets walkTaps",
      careSnap(gEnc) && careSnap(gEnc).walkTaps === 0,
      "walkTaps=" + (careSnap(gEnc) && careSnap(gEnc).walkTaps));
    gEnc.World.pause(false);
    const pAfter = farEmpty(gEnc, 9);
    acceptedWalk(gEnc, pAfter);
    check(prefix + " after encounter first walk free again",
      walkTapsOf(careSnap(gEnc)) === 1 && near(energyOf(gEnc, 0), 95),
      "walkTaps=" + (careSnap(gEnc) && careSnap(gEnc).walkTaps) + " en=" + energyOf(gEnc, 0));
  }

  // normal time drain still applies
  const gDrain = bootSeeded(game, { team: [0], care: { energy: 100 } });
  const pDrain = farEmpty(gDrain, 1);
  acceptedWalk(gDrain, pDrain);
  walkUntilIdle(gDrain, pDrain);
  const enDrain = energyOf(gDrain, 0);
  gDrain.clock.now = CLOCK0 + HOUR;
  gDrain.Care.tick();
  check(prefix + " normal daytime drain still applies",
    energyOf(gDrain, 0) < enDrain - 1,
    "before=" + enDrain + " after=" + energyOf(gDrain, 0));

  // parent auth still required
  const denied = await g.Care.parentDeductEnergy([0], 5, "wrong-pass");
  check(prefix + " parent deduct still rejects bad password", denied && denied.ok === false, JSON.stringify(denied));
  check(prefix + " parent reject keeps walked energy", near(energyOf(g, 0), 90), "en=" + energyOf(g, 0));

  const htmlAfter = fs.readFileSync(htmlPath, "utf8");
  check(prefix + " HTML source unchanged", htmlAfter === htmlBefore);
  check(prefix + " dump stayed synthetic", dumpAfter5[game.careKey] && dumpAfter5[game.tripKey]);
}

async function main() {
  note("VM harness only; fake localStorage; no browser; no real profiles");
  for (let i = 0; i < GAMES.length; i++) {
    try {
      await testGame(GAMES[i]);
    } catch (e) {
      fail(GAMES[i].id + " harness", e && e.stack ? e.stack : String(e));
    }
  }
  console.log(fails.length ? "FAILED " + fails.length : "ALL PASS");
  if (fails.length) {
    fails.forEach((f) => console.log(" - " + f));
    process.exit(1);
  }
}

main();
