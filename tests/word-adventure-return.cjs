"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const HTML_PATH = process.env.WORD_ADVENTURE_HTML || path.join(ROOT, "word-adventure", "index.html");
const SNOW = 4;
const AWAY_UP = 5;
const AWAY_DOWN = 3;
const fails = [];

function fail(name, detail) {
  fails.push(name + (detail ? " :: " + detail : ""));
  console.error("FAIL", name, detail || "");
}
function pass(name, detail) {
  console.log("PASS", name, detail || "");
}
function check(name, ok, detail) {
  if (ok) pass(name, detail);
  else fail(name, detail);
  return !!ok;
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
function pickScript(scripts, needle) {
  const hit = scripts.find((s) => s.indexOf(needle) >= 0);
  if (!hit) throw new Error("missing inline script: " + needle);
  return hit;
}

function makeStorage(seed) {
  const map = new Map(seed ? Object.entries(seed) : []);
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    dump() {
      const o = {};
      map.forEach((v, k) => { o[k] = v; });
      return o;
    }
  };
}

function makeClassList() {
  const s = new Set();
  return {
    add(c) { s.add(c); },
    remove(c) { s.delete(c); },
    contains(c) { return s.has(c); },
    toggle(c, on) { if (on === false) s.delete(c); else if (on === true) s.add(c); else if (s.has(c)) s.delete(c); else s.add(c); }
  };
}

function makeEl(id, extras) {
  return Object.assign({
    id: id || "",
    hidden: false,
    textContent: "",
    innerHTML: "",
    className: "",
    style: {
      getPropertyValue(k) { return this[k] || ""; },
      setProperty(k, v) { this[k] = String(v); }
    },
    children: [],
    parentNode: null,
    onclick: null,
    classList: makeClassList(),
    _ev: {},
    setAttribute() {},
    getAttribute() { return null; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(type, fn) { (this._ev[type] = this._ev[type] || []).push(fn); },
    removeEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  }, extras || {});
}

function makeCtx() {
  const noop = function () {};
  return new Proxy({
    canvas: null, fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
    font: "", textAlign: "", textBaseline: "", shadowColor: "", shadowBlur: 0
  }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "measureText") return () => ({ width: 8 });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop: noop });
      if (k === "getImageData") {
        return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)), width: w | 0, height: h | 0 });
      }
      if (k === "createImageData") {
        return (w, h) => ({ data: new Uint8ClampedArray(Math.max(0, (w | 0) * (h | 0) * 4)), width: w | 0, height: h | 0 });
      }
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

function makeCanvas(id) {
  const canvas = makeEl(id || "map", { width: 800, height: 600, clientWidth: 800, clientHeight: 600 });
  canvas.parentElement = makeEl("stage", { clientWidth: 800, clientHeight: 600 });
  canvas.getContext = function () { return makeCtx(); };
  return canvas;
}

function loadGame(storageDump) {
  const html = fs.readFileSync(HTML_PATH, "utf8");
  const scripts = extractScripts(html);
  const wordsSrc = pickScript(scripts, "root.WORDS = WORDS");
  const tripSrc = pickScript(scripts, "root.Trip = Trip");
  const worldSrc = pickScript(scripts, "root.World = {");
  const pageSrc = pickScript(scripts, "function onWord(id)");

  const storage = makeStorage(storageDump);
  const els = Object.create(null);
  const canvas = makeCanvas("map");
  els.map = canvas;
  const rafQ = [];
  let rafId = 1;
  let clock = Date.now();

  const document = {
    readyState: "complete",
    hidden: false,
    body: makeEl("body"),
    documentElement: makeEl("html"),
    getElementById(id) {
      if (!els[id]) els[id] = id === "map" ? canvas : makeEl(id);
      return els[id];
    },
    createElement(tag) {
      if (String(tag).toLowerCase() === "canvas") return makeCanvas("offscreen");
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
    requestAnimationFrame(fn) { rafQ.push(fn); return rafId++; },
    cancelAnimationFrame() {},
    performance: { now: () => clock },
    devicePixelRatio: 1,
    localStorage: storage,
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
  vm.runInContext(wordsSrc, sandbox, { filename: "words.js" });
  vm.runInContext(tripSrc, sandbox, { filename: "trip.js" });
  vm.runInContext(worldSrc, sandbox, { filename: "world.js" });
  vm.runInContext(pageSrc, sandbox, { filename: "page.js" });

  function flush(frames) {
    let n = frames == null ? 1 : frames;
    while (n-- > 0 && rafQ.length) {
      const q = rafQ.splice(0, rafQ.length);
      clock += 50;
      for (let i = 0; i < q.length; i++) q[i](clock);
    }
  }

  function tapSpot(spot) {
    const handlers = canvas._ev.pointerdown || [];
    const ev = { clientX: spot.x, clientY: spot.y, preventDefault() {}, stopPropagation() {} };
    for (let i = 0; i < handlers.length; i++) handlers[i](ev);
    flush(240);
  }

  return { sandbox, storage, canvas, els, flush, tapSpot };
}

function snapshot(game) {
  const T = game.sandbox.Trip;
  const dbg = game.sandbox.World.debug();
  return {
    level: T.level | 0,
    wave: T.wave | 0,
    round: T.round | 0,
    hold: !!T.hold,
    batch: (T.batch || []).slice(),
    marks: Array.prototype.slice.call(T.marks || []),
    spots: (dbg.spots || []).map((s) => ({ id: s.id | 0, x: s.x, y: s.y, outcome: s.outcome || "" }))
  };
}

function travelSnowAwayBack(game) {
  const T = game.sandbox.Trip;
  T.move(AWAY_UP);
  game.sandbox.World.refresh();
  T.move(AWAY_DOWN);
  game.sandbox.World.refresh();
  T.move(SNOW);
  game.sandbox.World.refresh();
}

function sameLayout(a, b) {
  if (a.batch.join(".") !== b.batch.join(".")) return false;
  if (a.spots.length !== b.spots.length) return false;
  for (let i = 0; i < a.spots.length; i++) {
    if (a.spots[i].id !== b.spots[i].id) return false;
    if (Math.abs(a.spots[i].x - b.spots[i].x) > 0.6) return false;
    if (Math.abs(a.spots[i].y - b.spots[i].y) > 0.6) return false;
  }
  return true;
}

function marksKept(before, after, ids) {
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if ((after.marks[id] | 0) < (before.marks[id] | 0)) return false;
  }
  return true;
}

function locksVisible(snap, judged) {
  const byId = {};
  snap.spots.forEach((s) => { byId[s.id] = s; });
  for (let i = 0; i < judged.win.length; i++) {
    const s = byId[judged.win[i]];
    if (!s || s.outcome !== "win") return false;
  }
  for (let i = 0; i < judged.miss.length; i++) {
    const s = byId[judged.miss[i]];
    if (!s || s.outcome !== "miss") return false;
  }
  return true;
}

function untriedOpen(snap, untried) {
  const byId = {};
  snap.spots.forEach((s) => { byId[s.id] = s; });
  for (let i = 0; i < untried.length; i++) {
    const s = byId[untried[i]];
    if (!s || s.outcome) return false;
  }
  return untried.length > 0;
}

function displayedLocked(snap) {
  return snap.spots.every((s) => s.outcome === "win" || s.outcome === "miss");
}

function tapLocked(game, snap) {
  const ask = game.els.askMask || game.sandbox.document.getElementById("askMask");
  const locked = snap.spots.filter((s) => s.outcome === "win" || s.outcome === "miss");
  for (let i = 0; i < locked.length; i++) {
    ask.classList.remove("show");
    game.tapSpot(locked[i]);
    if (ask.classList.contains("show")) return { ok: false, why: "locked spot opened ask id=" + locked[i].id };
  }
  return { ok: true, locked: locked.length };
}

function tapUntried(game, snap, untried) {
  const ask = game.els.askMask || game.sandbox.document.getElementById("askMask");
  const open = snap.spots.find((s) => s.id === untried[0]);
  if (!open) return { ok: false, why: "untried missing from map" };
  if (open.outcome) return { ok: false, why: "untried looks locked" };
  ask.classList.remove("show");
  game.tapSpot(open);
  if (!ask.classList.contains("show")) return { ok: false, why: "untried tap was a no-op" };
  return { ok: true };
}

function tapLockAndOpen(game, snap, judged, untried) {
  const lockedTap = tapLocked(game, snap);
  if (!lockedTap.ok) return lockedTap;
  if (!lockedTap.locked && judged && judged.win.length + judged.miss.length) {
    return { ok: false, why: "no visible locked spots" };
  }
  if (untried && untried.length) return tapUntried(game, snap, untried);
  return { ok: true };
}

function tapDisplayedLocked(game, snap) {
  const ask = game.els.askMask || game.sandbox.document.getElementById("askMask");
  for (let i = 0; i < snap.spots.length; i++) {
    const s = snap.spots[i];
    if (s.outcome !== "win" && s.outcome !== "miss") {
      return { ok: false, why: "open monster id=" + s.id };
    }
    ask.classList.remove("show");
    game.tapSpot(s);
    if (ask.classList.contains("show")) return { ok: false, why: "locked spot opened ask id=" + s.id };
  }
  return { ok: true };
}

function startSnow(game) {
  game.sandbox.Trip.move(SNOW);
  game.sandbox.World.refresh();
  if ((game.sandbox.Trip.level | 0) !== SNOW) throw new Error("Trip.move did not enter snow");
  if (!(game.sandbox.LANDS && game.sandbox.LANDS[SNOW] === "雪地")) throw new Error("level 4 is not snow");
}

function judgePartial(game) {
  const T = game.sandbox.Trip;
  const batch = (T.batch || []).slice();
  if (batch.length < 6) throw new Error("snow batch too small: " + batch.length);
  const win = batch.slice(0, 2);
  const miss = batch.slice(2, 4);
  const untried = batch.slice(4);
  win.forEach((id) => {
    const res = T.judge(id, true);
    if (!res || !res.ok) throw new Error("win failed " + id);
  });
  miss.forEach((id) => {
    const res = T.judge(id, false);
    if (!res || res.ok) throw new Error("miss failed " + id);
  });
  game.sandbox.World.refresh();
  return { win, miss, untried, batch };
}

function playSnowRound1(game) {
  const T = game.sandbox.Trip;
  let guard = 0;
  while ((T.round | 0) === 1) {
    const p = T.progress(SNOW);
    if (p.total > 0 && p.n >= p.total) break;
    if (++guard > 80) throw new Error("snow round 1 did not finish");
    const batch = (T.batch || []).slice();
    if (!batch.length) {
      T.advance();
      game.sandbox.World.refresh();
      continue;
    }
    for (let i = 0; i < batch.length; i++) {
      const id = batch[i];
      if (T.outcome(id) || T.done(id)) continue;
      const res = T.judge(id, true);
      if (!res || !res.ok) throw new Error("region win failed " + id);
    }
    T.advance();
    game.sandbox.World.refresh();
  }
  if (T.hold) {
    T.advance();
    game.sandbox.World.refresh();
  }
  const done = T.progress(SNOW);
  if ((T.round | 0) !== 1 || done.n !== done.total) {
    throw new Error("snow progress " + done.n + "/" + done.total + " round=" + T.round);
  }
  return done;
}

function snowIds(game) {
  const marks = game.sandbox.Trip.marks || [];
  const ids = [];
  for (let i = 0; i < marks.length; i++) {
    if ((marks[i] | 0) >= 1) ids.push(i);
  }
  return ids;
}

function runPartial() {
  const game = loadGame();
  startSnow(game);
  const judged = judgePartial(game);
  const before = snapshot(game);
  check("partial before travel has locks", locksVisible(before, judged), JSON.stringify(before.spots.map((s) => s.id + ":" + s.outcome)));
  const tap0 = tapLocked(game, before);
  check("partial before travel locked taps are no-ops", tap0.ok, tap0.why || "");

  travelSnowAwayBack(game);
  const back = snapshot(game);
  check("partial return same words/positions", sameLayout(before, back), "before=" + before.batch.join(".") + " after=" + back.batch.join("."));
  check("partial return visible locks", locksVisible(back, judged), JSON.stringify(back.spots.map((s) => s.id + ":" + s.outcome)));
  check("partial return untried open", untriedOpen(back, judged.untried), judged.untried.join("."));
  check("partial return marks kept", marksKept(before, back, judged.win), "");
  const tap1 = tapLockAndOpen(game, back, judged, judged.untried);
  check("partial return taps match locks/open", tap1.ok, tap1.why || "");
  check("partial missed still locked after travel", judged.miss.every((id) => game.sandbox.Trip.outcome(id) === "miss"), judged.miss.join("."));

  const re = loadGame(game.storage.dump());
  const rel = snapshot(re);
  check("partial reload same words/positions", sameLayout(before, rel), "reload=" + rel.batch.join("."));
  check("partial reload visible locks", locksVisible(rel, judged), JSON.stringify(rel.spots.map((s) => s.id + ":" + s.outcome)));
  check("partial reload untried open", untriedOpen(rel, judged.untried), "");
  check("partial reload marks kept", marksKept(before, rel, judged.win), "");
  const tap2 = tapLockAndOpen(re, rel, judged, judged.untried);
  check("partial reload taps match locks/open", tap2.ok, tap2.why || "");
}

function runRetry() {
  const game = loadGame();
  startSnow(game);
  const judged = judgePartial(game);
  const before = snapshot(game);
  judged.untried.forEach((id) => {
    const res = game.sandbox.Trip.judge(id, true);
    if (!res || !res.ok) fail("retry finish untried", "judge failed " + id);
  });
  game.sandbox.Trip.advance();
  game.sandbox.World.refresh();
  const wave2 = snapshot(game);
  const missOpenEarly = judged.miss.filter((id) => wave2.batch.indexOf(id) >= 0 && !game.sandbox.Trip.outcome(id));
  check("missed stay unavailable through first intervening wave", missOpenEarly.length === 0, missOpenEarly.join("."));
  (game.sandbox.Trip.batch || []).slice().forEach((id) => {
    if (!game.sandbox.Trip.outcome(id)) game.sandbox.Trip.judge(id, true);
  });
  game.sandbox.Trip.advance();
  game.sandbox.World.refresh();
  const wave3 = snapshot(game);
  const retry = judged.miss.filter((id) => wave3.batch.indexOf(id) >= 0 && !game.sandbox.Trip.outcome(id));
  check("missed retry after full intervening wave", retry.length === judged.miss.length, "retry=" + retry.join(".") + " batch=" + wave3.batch.join("."));
  check("retry marks kept", marksKept(before, wave3, judged.win), "");
}

function runRegionDone() {
  const game = loadGame();
  startSnow(game);
  const prog = playSnowRound1(game);
  const before = snapshot(game);
  const won = snowIds(game);
  check("region complete in round 1", prog.n === prog.total && before.round === 1, prog.n + "/" + prog.total);
  travelSnowAwayBack(game);
  const back = snapshot(game);
  const backProg = game.sandbox.Trip.progress(SNOW);
  check("region return still complete", backProg.n === backProg.total && back.round === 1, backProg.n + "/" + backProg.total);
  check("region return displayed monsters locked", displayedLocked(back), JSON.stringify(back.spots.map((s) => s.id + ":" + s.outcome)));
  check("region return marks kept", marksKept(before, back, won), "");
  const tap1 = tapDisplayedLocked(game, back);
  check("region return displayed taps stay locked", tap1.ok, tap1.why || "");

  const re = loadGame(game.storage.dump());
  re.sandbox.Trip.move(SNOW);
  re.sandbox.World.refresh();
  const rel = snapshot(re);
  const relProg = re.sandbox.Trip.progress(SNOW);
  check("region reload still complete", relProg.n === relProg.total && rel.round === 1, relProg.n + "/" + relProg.total + " spots=" + rel.spots.length);
  check("region reload displayed monsters locked", displayedLocked(rel), JSON.stringify(rel.spots.map((s) => s.id + ":" + s.outcome)));
  check("region reload marks kept", marksKept(before, rel, won), "");
  const tap2 = tapDisplayedLocked(re, rel);
  check("region reload displayed taps stay locked", tap2.ok, tap2.why || "");
}

function main() {
  if (!fs.existsSync(HTML_PATH)) {
    console.error("missing", HTML_PATH);
    process.exit(2);
  }
  console.log("HTML", HTML_PATH);
  runPartial();
  runRetry();
  runRegionDone();
  if (fails.length) {
    console.error("RESULT FAIL", fails.length);
    fails.forEach((f) => console.error(" -", f));
    process.exit(1);
  }
  console.log("RESULT PASS");
}

main();
