"use strict";

/**
 * Portable Node VM checks for card undo / retract in both adventure games.
 * Fake localStorage only. No browser, no real player saves.
 *
 *   node tests/undo-retract.cjs
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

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
  const api = {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    dump() {
      const o = {};
      map.forEach((v, k) => { o[k] = v; });
      return o;
    },
    failNext: false
  };
  const rawSet = api.setItem.bind(api);
  api.setItem = function (k, v) {
    if (api.failNext) {
      api.failNext = false;
      throw new Error("quota");
    }
    return rawSet(k, v);
  };
  return api;
}

function makeEl(id) {
  return {
    id: id || "",
    hidden: false,
    textContent: "",
    innerHTML: "",
    className: "",
    style: {
      setProperty(k, v) { this[k] = String(v); },
      getPropertyValue(k) { return this[k] || ""; }
    },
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

function loadHtml(htmlPath, storageDump, extras) {
  extras = extras || {};
  const html = fs.readFileSync(htmlPath, "utf8");
  const scripts = extractScripts(html);
  const wordsSrc = pickScript(scripts, extras.wordsNeedle || "root.WORDS = WORDS");
  const tripSrc = pickScript(scripts, "root.Trip = Trip");
  const worldSrc = extras.world ? pickScript(scripts, "root.World = {") : null;
  const storage = makeStorage(storageDump);
  const els = Object.create(null);
  const document = {
    readyState: "complete",
    hidden: false,
    body: makeEl("body"),
    documentElement: makeEl("html"),
    head: makeEl("head"),
    getElementById(id) {
      if (!els[id]) els[id] = makeEl(id);
      return els[id];
    },
    createElement(tag) { return makeEl(tag); },
    querySelector() { return null; },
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
  if (extras.before) extras.before.forEach((src, i) => vm.runInContext(src, sandbox, { filename: "before" + i + ".js" }));
  vm.runInContext(wordsSrc, sandbox, { filename: "words.js" });
  vm.runInContext(tripSrc, sandbox, { filename: "trip.js" });
  if (worldSrc) vm.runInContext(worldSrc, sandbox, { filename: "world.js" });
  return { sandbox, storage, html };
}

function marksOf(T) {
  return Array.prototype.slice.call(T.marks || []);
}

function keyOf(html, kind) {
  const official = html.indexOf("alpha-hum-demo-v36") < 0 && html.indexOf("alpha-hum-v36") >= 0;
  if (html.indexOf("alpha-hum-demo-v36") >= 0 || official) {
    const p = official ? "alpha-hum-" : "alpha-hum-demo-";
    if (kind === "main") return p + "v36";
    if (kind === "hw") return p + "v36-hw";
    if (kind === "bak") return p + "v36-rawbak";
    if (kind === "care") return p + "v36-care";
    if (kind === "rare") return p + "rare";
  }
  if (kind === "main") return "xiaolong-v36";
  if (kind === "hw") return "xiaolong-v36-hw";
  if (kind === "bak") return "xiaolong-v36-rawbak";
  if (kind === "care") return "xiaolong-v36-care";
  if (kind === "rare") return "v36-rare";
  return "";
}

function wordOf(game, id) {
  const W = game.sandbox.WORDS || [];
  return W[id] && W[id].word ? String(W[id].word) : "";
}

function hwVal(game, word, kind) {
  const raw = game.storage.getItem(keyOf(game.html, kind || "hw"));
  if (!raw) return 0;
  const hw = JSON.parse(raw);
  return hw && hw.words ? (hw.words[word] | 0) : 0;
}

function hwDropped(game, word) {
  const raw = game.storage.getItem(keyOf(game.html, "hw"));
  if (!raw) return false;
  const hw = JSON.parse(raw);
  return !!(hw && hw.drop && hw.drop[word]);
}

function playWin(T, id) {
  if (T.gap) return T.see(id, true);
  return T.judge(id, true);
}

function clearBatchWins(T) {
  const ids = (T.batch || []).slice();
  ids.forEach((id) => {
    if (T.outcome(id)) return;
    playWin(T, id);
  });
}

function finishRound(T, wantRound) {
  let guard = 0;
  let lv = 0;
  while ((T.round | 0) < wantRound && guard++ < 1200) {
    if (!(T.batch || []).length) T.advance();
    const ids = (T.batch || []).slice();
    ids.forEach((id) => {
      if (T.outcome(id)) return;
      playWin(T, id);
    });
    if ((T.batch || []).length && (T.hold || T.batch.every((id) => T.outcome(id)))) T.advance();
    const prog = T.progress(T.level);
    if (prog && prog.total && prog.n >= prog.total) {
      lv = ((T.level | 0) + 1) % 11;
      T.move(lv);
    }
  }
  return (T.round | 0) >= wantRound;
}

function testKarson(htmlPath) {
  const g0 = loadHtml(htmlPath, {}, { world: true });
  const T0 = g0.sandbox.Trip;
  check("karson retract api", typeof T0.retract === "function");
  check("karson world drop api", g0.sandbox.World && typeof g0.sandbox.World.dropTempFollower === "function");
  check("invalid retract false", T0.retract(-1) === false && T0.retract(99999) === false && T0.retract(0) === false);

  const first = (T0.batch || [])[0];
  check("boot batch", first != null, "batch=" + (T0.batch || []).join(","));
  const other = (T0.batch || []).find((id) => id !== first);
  playWin(T0, first);
  if (other != null) playWin(T0, other);
  const beforeMarks = marksOf(T0);
  check("won mark>0", (beforeMarks[first] | 0) >= 1);
  check("karson win no auto team", (T0.team || []).length === 0, "team=" + (T0.team || []).join(","));

  const careKey = keyOf(g0.html, "care");
  const rareKey = keyOf(g0.html, "rare");
  g0.storage.setItem(careKey, JSON.stringify({ v: 1, food: 77, heroId: 3, pets: { 3: { alive: true, seen: true } } }));
  g0.storage.setItem(rareKey, JSON.stringify({ owned: { 166: { id: 166, rank: 1 } }, seen: { 166: 1 }, miss: 2, starter: 1 }));
  const careBefore = g0.storage.getItem(careKey);
  const rareBefore = g0.storage.getItem(rareKey);

  if (g0.sandbox.World && typeof g0.sandbox.World.enlist === "function") {
    try { g0.sandbox.World.enlist(first); } catch (e) {}
  }

  const dumpBeforeRetract = g0.storage.dump();
  const ok = T0.retract(first);
  check("retract true", ok === true);
  check("retracted mark 0", (T0.marks[first] | 0) === 0);
  if (other != null) check("other card kept", (T0.marks[other] | 0) === (beforeMarks[other] | 0), "other=" + T0.marks[other]);
  check("repeat retract false", T0.retract(first) === false);
  check("care key unchanged", g0.storage.getItem(careKey) === careBefore);
  check("rare key unchanged", g0.storage.getItem(rareKey) === rareBefore);

  const w = wordOf(g0, first);
  check("hw dropped", hwDropped(g0, w) && hwVal(g0, w) === 0, "hw=" + hwVal(g0, w));
  if (other != null) {
    const ow = wordOf(g0, other);
    check("other hw kept", hwVal(g0, ow) >= 1, "hw=" + hwVal(g0, ow));
  }

  const inBatch = (T0.batch || []).indexOf(first) >= 0;
  if (inBatch) check("current outcome miss", T0.outcome(first) === "miss", "outcome=" + T0.outcome(first));
  else check("not immediately reopened", (T0.batch || []).indexOf(first) < 0);

  const skip = T0.missSkip && (T0.missSkip[first] | 0);
  check("two-wave skip armed", skip > 0, "skip=" + skip);

  const g1 = loadHtml(htmlPath, g0.storage.dump(), { world: true });
  const T1 = g1.sandbox.Trip;
  check("reload mark stays 0", (T1.marks[first] | 0) === 0);
  if (other != null) check("reload other kept", (T1.marks[other] | 0) >= 1);
  check("reload skip kept", (T1.missSkip[first] | 0) > 0, "skip=" + T1.missSkip[first]);
  if ((T1.batch || []).indexOf(first) >= 0) {
    check("reload locked miss", T1.outcome(first) === "miss", "outcome=" + T1.outcome(first));
  } else {
    check("reload not reopened yet", true);
  }

  (T1.batch || []).forEach((id) => { if (!T1.outcome(id)) playWin(T1, id); });
  T1.advance();
  const after1Open = (T1.batch || []).indexOf(first) >= 0 && !T1.outcome(first);
  check("wave+1 still delayed", !after1Open, "batch=" + (T1.batch || []).join(",") + " outcome=" + T1.outcome(first) + " skip=" + T1.missSkip[first]);
  (T1.batch || []).forEach((id) => { if (!T1.outcome(id)) playWin(T1, id); });
  T1.advance();
  const eligible = (T1.batch || []).indexOf(first) >= 0 && !T1.done(first) && !T1.outcome(first);
  check("wave+2 eligible or later", eligible || (T1.missSkip[first] | 0) === 0, "batch=" + (T1.batch || []).join(",") + " skip=" + T1.missSkip[first] + " outcome=" + T1.outcome(first));

  let guard = 0;
  while ((T1.batch || []).indexOf(first) < 0 && guard++ < 40) {
    (T1.batch || []).forEach((id) => { if (!T1.outcome(id)) playWin(T1, id); });
    T1.advance();
  }
  check("relearn offered", (T1.batch || []).indexOf(first) >= 0, "batch=" + (T1.batch || []).join(","));
  if ((T1.batch || []).indexOf(first) >= 0 && !T1.outcome(first)) {
    playWin(T1, first);
    check("relearn mark restored", (T1.marks[first] | 0) >= 1);
    check("relearn hw restored", hwVal(g1, w) >= 1 && !hwDropped(g1, w), "hw=" + hwVal(g1, w));
  }

  const g2 = loadHtml(htmlPath, {}, { world: false });
  const T2 = g2.sandbox.Trip;
  const reached2 = finishRound(T2, 2);
  check("finish round 2 setup", reached2, "round=" + T2.round);
  const victim = marksOf(T2).findIndex((m) => (m | 0) >= 1);
  const keepId = marksOf(T2).findIndex((m, i) => i !== victim && (m | 0) >= 1);
  const keepMark = keepId >= 0 ? (T2.marks[keepId] | 0) : 0;
  check("round2 retract", reached2 && T2.retract(victim) === true);
  check("round dropped from 2", reached2 && (T2.round | 0) === 1, "round=" + T2.round);
  if (keepId >= 0) check("round2 other stars kept", (T2.marks[keepId] | 0) === keepMark);
  const g2b = loadHtml(htmlPath, g2.storage.dump());
  check("round2 reload stays 1", (g2b.sandbox.Trip.round | 0) === 1, "round=" + g2b.sandbox.Trip.round);
  check("round2 reload victim 0", (g2b.sandbox.Trip.marks[victim] | 0) === 0);

  const g3 = loadHtml(htmlPath, {}, { world: false });
  const T3 = g3.sandbox.Trip;
  const reached3 = finishRound(T3, 3);
  check("finish round 3 setup", reached3, "round=" + T3.round);
  const v3 = 0;
  const keep3 = 1;
  const keep3m = T3.marks[keep3] | 0;
  check("round3 retract", reached3 && T3.retract(v3) === true);
  check("completion undone", reached3 && (T3.round | 0) < 3, "round=" + T3.round);
  check("round3 other kept", (T3.marks[keep3] | 0) === keep3m);
  check("round3 no grant", (T3.marks[v3] | 0) === 0);

  const g4 = loadHtml(htmlPath, {}, { world: false });
  const T4 = g4.sandbox.Trip;
  const id4 = (T4.batch || [])[0];
  playWin(T4, id4);
  const snap = g4.storage.dump();
  g4.storage.failNext = true;
  const failed = T4.retract(id4);
  check("persist failure false", failed === false);
  const g4b = loadHtml(htmlPath, g4.storage.dump());
  check("persist failure keeps mark", (g4b.sandbox.Trip.marks[id4] | 0) >= 1, "mark=" + g4b.sandbox.Trip.marks[id4]);

  const exported = JSON.parse(g1.storage.getItem(keyOf(g1.html, "main")) || "{}");
  check("export main has words", exported.marks && exported.words);
}

function testAlpha(htmlPath, dir) {
  const before = [
    fs.readFileSync(path.join(dir, "questions.js"), "utf8"),
    fs.readFileSync(path.join(dir, "game.js"), "utf8")
  ];
  const g = loadHtml(htmlPath, {}, { world: true, before, wordsNeedle: "root.WORDS = WORDS" });
  const T = g.sandbox.Trip;
  const wordN = (g.sandbox.WORDS || []).length;
  const qsrc = fs.readFileSync(path.join(dir, "questions.js"), "utf8");
  const officialDeck = qsrc.indexOf('id: "p5-hum"') >= 0 && qsrc.indexOf("trial: false") >= 0;
  if (officialDeck) {
    check("alpha official questions keep first 86", wordN > 86, "n=" + wordN);
    const sandbox = { window: {} };
    sandbox.window.window = sandbox.window;
    vm.runInNewContext(qsrc, sandbox, { filename: "questions.js" });
    const list = sandbox.window.AlphaQuestions || [];
    let firstBlanks = 0;
    list.slice(0, 86).forEach((q) => { firstBlanks += Array.isArray(q.answers) ? q.answers.length : 0; });
    check("alpha official first 86 blanks 219", firstBlanks === 219, "blanks=" + firstBlanks);
    check("alpha official first qid l3-01", list[0] && list[0].id === "l3-01", list[0] && list[0].id);
    check("alpha official index 85 qid l9-17", list[85] && list[85].id === "l9-17", list[85] && list[85].id);
  } else check("alpha 1 question", wordN === 1, "n=" + wordN);
  check("alpha retract api", typeof T.retract === "function");
  const id = 0;
  check("alpha start batch", (T.batch || []).indexOf(id) >= 0, "batch=" + (T.batch || []).join(","));
  playWin(T, id);
  check("alpha won", (T.marks[id] | 0) >= 1, "mark=" + T.marks[id] + " round=" + T.round);
  check("alpha win no auto team", (T.team || []).length === 0, "team=" + (T.team || []).join(","));
  const roundAfterWin = T.round | 0;
  check("alpha retract", T.retract(id) === true);
  check("alpha mark 0", (T.marks[id] | 0) === 0);
  check("alpha no grant", (T.marks[id] | 0) === 0);
  check("alpha round back", (T.round | 0) === 1, "was " + roundAfterWin + " now " + T.round);
  if ((T.batch || []).indexOf(id) >= 0) check("alpha locked miss", T.outcome(id) === "miss", "outcome=" + T.outcome(id));
  const gR = loadHtml(htmlPath, g.storage.dump(), { world: true, before, wordsNeedle: "root.WORDS = WORDS" });
  check("alpha reload 0", (gR.sandbox.Trip.marks[id] | 0) === 0);
  const T2 = gR.sandbox.Trip;
  T2.advance();
  check("alpha wave+1 no softlock", (T2.batch || []).length > 0, "batch=" + (T2.batch || []).join(",") + " gap=" + T2.gap);
  check("alpha wave+1 no grant", (T2.marks[id] | 0) === 0);
  if (T2.gap) {
    (T2.batch || []).forEach((qid) => { if (!T2.outcome(qid)) T2.see(qid, true); });
  } else {
    (T2.batch || []).forEach((qid) => { if (!T2.outcome(qid) && qid !== id) playWin(T2, qid); });
  }
  if (T2.hold) T2.advance();
  check("alpha later batch exists", (T2.batch || []).length > 0 || (T2.round | 0) >= 1, "batch=" + (T2.batch || []).join(","));
  check("alpha still unlearned until win", (T2.marks[id] | 0) === 0 || (T2.batch || []).indexOf(id) >= 0);
}

function testBackupExport(htmlPath) {
  const g = loadHtml(htmlPath, {});
  const T = g.sandbox.Trip;
  const a = (T.batch || [])[0];
  const b = (T.batch || [])[1];
  playWin(T, a);
  if (b != null) playWin(T, b);
  T.retract(a);
  const main = JSON.parse(g.storage.getItem(keyOf(g.html, "main")));
  const hw = JSON.parse(g.storage.getItem(keyOf(g.html, "hw")));
  const wa = wordOf(g, a);
  const idx = (main.words || []).indexOf(wa);
  check("backup export main 0", idx >= 0 && (main.marks[idx] | 0) === 0);
  check("backup export hw drop", !!(hw.drop && hw.drop[wa]) && !(hw.words && hw.words[wa]));
  if (b != null) {
    const wb = wordOf(g, b);
    const ib = (main.words || []).indexOf(wb);
    check("backup export other kept", ib >= 0 && (main.marks[ib] | 0) >= 1);
  }
}

const ROOT = path.resolve(__dirname, "..");
const karson = process.argv[2] || path.join(ROOT, "word-adventure", "index.html");
const alpha = process.argv[3] || path.join(ROOT, "alpha-humanities", "index.html");
const alphaDir = process.argv[4] || path.join(ROOT, "alpha-humanities");
if (!karson) {
  console.error("usage: node tests/undo-retract.cjs [karson.html] [alpha.html] [alphaDir]");
  process.exit(2);
}

testKarson(karson);
testBackupExport(karson);
if (alpha && alphaDir) testAlpha(alpha, alphaDir);

if (fails.length) {
  console.error("FAILED " + fails.length);
  fails.forEach((f) => console.error(" - " + f));
  process.exit(1);
}
console.log("ALL PASS");
