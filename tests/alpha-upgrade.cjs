"use strict";

/**
 * Alpha 5.20 => 5.24 upgrade regression.
 * Isolated Node VM. Real 5.20 fixture from git c4e1ae5 scripts.
 * Fake localStorage only. No browser, no network, no repo writes.
 *
 * Round 3 is the unplayable game-over sentinel. An old fully-cleared
 * save (86 humanities at 2 stars) must reopen in playable round 2,
 * keep those 86 double stars, and start every new science card at 0.
 * First win on a new card is 1, second win is 2. After every new card
 * reaches 2, the game returns to 3 and stays 3 on reload.
 *
 *   node tests/alpha-upgrade.cjs
 *
 * Other bank/hash checks live in tests/alpha-science-bank.cjs.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const vm = require("vm");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const TARGET = "5.24";
const ORIGIN = "c4e1ae5";
const LEGACY_N = 86;
const NLV = 11;
const MAIN = "alpha-hum-v36";
const HW = "alpha-hum-v36-hw";
const RARE = "alpha-hum-rare";
const DECK_ID = "p5-hum";
const DECK_LABEL = "小五人文科及科學";
const HUM = [
  { land: 0, lesson: 3, topic: "天天好心情" },
  { land: 1, lesson: 4, topic: "人際關係" },
  { land: 2, lesson: 5, topic: "遇到危機時" },
  { land: 3, lesson: 8, topic: "香港的經濟發展" },
  { land: 4, lesson: 9, topic: "不同行業的發展" },
];
const SCI = [
  { land: 5, lesson: 1, topic: "青春期的轉變" },
  { land: 6, lesson: 3, topic: "呼吸系統和消化系統" },
  { land: 7, lesson: 4, topic: "微生物放大鏡" },
  { land: 8, lesson: 5, topic: "抗生素的應用" },
  { land: 9, lesson: 6, topic: "空氣的特性" },
];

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

function gitShow(revPath) {
  return execFileSync("git", ["show", revPath], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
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
function makeEl(id) {
  return {
    id: id || "",
    hidden: false,
    textContent: "",
    innerHTML: "",
    className: "",
    style: { setProperty() {}, getPropertyValue() { return ""; } },
    children: [],
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
    setAttribute() {},
    getAttribute() { return null; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; },
  };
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
    },
  };
}
function loadHtml(html, storageDump, before) {
  const scripts = extractScripts(html);
  const wordsSrc = pickScript(scripts, "root.WORDS = WORDS");
  const tripSrc = pickScript(scripts, "root.Trip = Trip");
  const storage = makeStorage(storageDump);
  const session = makeStorage();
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
    removeEventListener() {},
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
    sessionStorage: session,
    document,
    Image: function () { this.complete = false; this.naturalWidth = 0; },
    matchMedia() { return { matches: false, addListener() {}, addEventListener() {} }; },
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle() { return {}; },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  (before || []).forEach((src, i) => vm.runInContext(src, sandbox, { filename: "before" + i + ".js" }));
  vm.runInContext(wordsSrc, sandbox, { filename: "words.js" });
  vm.runInContext(tripSrc, sandbox, { filename: "trip.js" });
  return { sandbox, storage, html };
}

function loadBank(src, filename) {
  const sandbox = { window: {} };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(src, sandbox, { filename: filename || "questions.js" });
  return {
    deck: sandbox.window.AlphaDeck || {},
    list: Array.isArray(sandbox.window.AlphaQuestions) ? sandbox.window.AlphaQuestions : [],
  };
}

function marksOf(T) {
  return Array.prototype.slice.call(T.marks || []);
}
function saveOf(game) {
  try { return JSON.parse(game.storage.getItem(MAIN) || "null"); } catch (e) { return null; }
}
function playWin(T, id) {
  if (T.gap) return T.see(id, true);
  return T.judge(id, true);
}
function playMiss(T, id) {
  if (T.gap) return T.see(id, false);
  return T.judge(id, false);
}
function clearBatch(T, missId) {
  (T.batch || []).slice().forEach((id) => {
    if (T.outcome(id)) return;
    if (missId != null && (id | 0) === (missId | 0)) playMiss(T, id);
    else playWin(T, id);
  });
}
function landIdle(T) {
  const prog = T.progress(T.level);
  if (!prog || !(prog.total | 0)) return true;
  return (prog.n | 0) >= (prog.total | 0);
}
function finishRound(T, wantRound) {
  let guard = 0;
  while ((T.round | 0) < wantRound && guard++ < 1600) {
    if (landIdle(T)) {
      T.move(((T.level | 0) + 1) % NLV);
      continue;
    }
    if (!(T.batch || []).length) T.advance();
    clearBatch(T);
    if ((T.batch || []).length && (T.hold || T.batch.every((id) => T.outcome(id)))) T.advance();
    if (landIdle(T)) T.move(((T.level | 0) + 1) % NLV);
  }
  return (T.round | 0) >= wantRound;
}
function hardLandOf(order, id) {
  if (!order || !order.length) return -1;
  const at = order.indexOf(id | 0);
  return at < 0 ? -1 : at % NLV;
}
function sciIds(words) {
  const out = [];
  for (let i = LEGACY_N; i < (words || []).length; i++) out.push(i);
  return out;
}
function firstSciInBatch(T, words) {
  return (T.batch || []).find((id) => (id | 0) >= LEGACY_N && words[id]);
}
function huntSci(T, words) {
  let id = firstSciInBatch(T, words);
  if (id != null) return id;
  for (let lv = 5; lv <= 9; lv++) {
    T.move(lv);
    id = firstSciInBatch(T, words);
    if (id != null) return id;
    let guard = 0;
    while (guard++ < 40) {
      if (!(T.batch || []).length) T.advance();
      id = firstSciInBatch(T, words);
      if (id != null) return id;
      clearBatch(T);
      if ((T.batch || []).length && (T.hold || T.batch.every((x) => T.outcome(x)))) T.advance();
      id = firstSciInBatch(T, words);
      if (id != null) return id;
      if (landIdle(T)) break;
    }
  }
  return firstSciInBatch(T, words);
}

function writeOldTree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha520-"));
  fs.writeFileSync(path.join(dir, "index.html"), gitShow(ORIGIN + ":alpha-humanities/index.html"));
  fs.writeFileSync(path.join(dir, "questions.js"), gitShow(ORIGIN + ":alpha-humanities/questions.js"));
  fs.writeFileSync(path.join(dir, "game.js"), gitShow(ORIGIN + ":alpha-humanities/game.js"));
  return dir;
}

function loadOld(dir, seed) {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const before = [
    fs.readFileSync(path.join(dir, "questions.js"), "utf8"),
    fs.readFileSync(path.join(dir, "game.js"), "utf8"),
  ];
  return loadHtml(html, seed || { "alpha-hum-v36-nolegacy": "1" }, before);
}

function loadNew(seed) {
  const htmlPath = path.join(ROOT, "alpha-humanities", "index.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  const before = [
    fs.readFileSync(path.join(ROOT, "alpha-humanities", "questions.js"), "utf8"),
    fs.readFileSync(path.join(ROOT, "alpha-humanities", "game.js"), "utf8"),
  ];
  return loadHtml(html, seed, before);
}

function builtTarget() {
  const htmlPath = path.join(ROOT, "alpha-humanities", "index.html");
  const qPath = path.join(ROOT, "alpha-humanities", "questions.js");
  if (!fs.existsSync(htmlPath) || !fs.existsSync(qPath)) {
    return { ok: false, why: "missing built html or questions.js" };
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  const bank = loadBank(fs.readFileSync(qPath, "utf8"));
  const reasons = [];
  if (html.indexOf(">" + TARGET + "</span>") < 0) reasons.push("html badge not " + TARGET);
  if (html.indexOf("function extendHardOrder(order, n)") < 0) reasons.push("html missing extendHardOrder");
  if (String(bank.deck.id || "") !== DECK_ID) reasons.push("deck id " + bank.deck.id);
  if (String(bank.deck.label || "") !== DECK_LABEL) reasons.push("deck label " + bank.deck.label);
  if (!(bank.list.length > LEGACY_N)) reasons.push("questions n=" + bank.list.length);
  SCI.forEach((s) => {
    if (!bank.list.some((q) => q && q.topic === s.topic && String(q.id || "").indexOf("s" + s.lesson + "-") === 0)) {
      reasons.push("missing " + s.topic);
    }
  });
  return { ok: reasons.length === 0, why: reasons.join("; "), bank, html };
}

function seedTeamRare(game) {
  const T = game.sandbox.Trip;
  const unlocked = typeof T.unlocked === "function" ? T.unlocked() : [];
  if (unlocked.length) T.setTeam(unlocked.slice(0, Math.min(3, unlocked.length)));
  const rare = { owned: { 173: { id: 173, rank: 1 } }, seen: { 173: 1 }, miss: 2, starter: 1 };
  game.storage.setItem(RARE, JSON.stringify(rare));
  return {
    team: (T.team || []).slice(),
    rare: game.storage.getItem(RARE),
    marks: marksOf(T),
  };
}

function makeHardMid(dir) {
  const g = loadOld(dir);
  const T = g.sandbox.Trip;
  T.setMode("hard");
  T.move(2);
  const missId = (T.batch || [])[0];
  check("old hard boot batch", missId != null, "batch=" + (T.batch || []).join(","));
  playMiss(T, missId);
  (T.batch || []).forEach((id) => {
    if (id === missId || T.outcome(id)) return;
    playWin(T, id);
  });
  const extra = seedTeamRare(g);
  const raw = saveOf(g);
  const order = raw && raw.hardOrder && raw.hardOrder[1];
  check("old hardOrder length 86", !!(order && order.length === LEGACY_N), order && ("n=" + order.length));
  check("old hard missed id", !!(raw && Array.isArray(raw.missIds) && raw.missIds.indexOf(missId) >= 0), raw && JSON.stringify(raw.missIds));
  check("old hard batch kept", !!(raw && Array.isArray(raw.batch) && raw.batch.length), raw && (raw.batch || []).join(","));
  return {
    dump: g.storage.dump(),
    raw,
    missId,
    batch: (raw.batch || []).slice(),
    level: raw.level | 0,
    order: (order || []).slice(),
    team: extra.team,
    rare: extra.rare,
    marks: extra.marks,
    words: g.sandbox.WORDS,
  };
}

function makeRound2(dir) {
  const g = loadOld(dir);
  const T = g.sandbox.Trip;
  check("old round1 to 2", finishRound(T, 2), "round=" + T.round);
  let bumped = 0;
  let guard = 0;
  while (bumped < 8 && guard++ < 400) {
    if (landIdle(T)) {
      T.move(((T.level | 0) + 1) % NLV);
      continue;
    }
    if (!(T.batch || []).length) T.advance();
    (T.batch || []).forEach((id) => {
      if (bumped >= 8 || T.outcome(id)) return;
      if ((T.marks[id] | 0) === 1) {
        playWin(T, id);
        bumped++;
      } else if (!T.outcome(id)) {
        playWin(T, id);
      }
    });
    if ((T.batch || []).length && (T.hold || T.batch.every((id) => T.outcome(id)))) T.advance();
    if (landIdle(T)) T.move(((T.level | 0) + 1) % NLV);
  }
  const extra = seedTeamRare(g);
  const raw = saveOf(g);
  const marks = marksOf(T);
  check("old round2 all 86 >=1", marks.length === LEGACY_N && marks.every((m) => (m | 0) >= 1), "n=" + marks.length);
  check("old round2 some 2", marks.some((m) => (m | 0) >= 2), "twos=" + marks.filter((m) => (m | 0) >= 2).length);
  check("old round2 stays 2", (T.round | 0) === 2, "round=" + T.round);
  return { dump: g.storage.dump(), raw, marks, level: T.level | 0, team: extra.team, rare: extra.rare };
}

function makeRound3(dir) {
  const g = loadOld(dir);
  const T = g.sandbox.Trip;
  check("old finish round3", finishRound(T, 3), "round=" + T.round);
  const extra = seedTeamRare(g);
  const marks = marksOf(T);
  check("old round3 all 86 ==2", marks.length === LEGACY_N && marks.every((m) => (m | 0) >= 2), "n=" + marks.length);
  return { dump: g.storage.dump(), raw: saveOf(g), marks, level: T.level | 0, team: extra.team, rare: extra.rare };
}

function testHardMid(fix) {
  const g = loadNew(fix.dump);
  const T = g.sandbox.Trip;
  const W = g.sandbox.WORDS || [];
  const raw = saveOf(g);
  check("hard upgrade words >86", W.length > LEGACY_N, "n=" + W.length);
  check("hard mode kept", T.mode === "hard", T.mode);
  check("hard level kept", (T.level | 0) === (fix.level | 0), "lv=" + T.level + " old=" + fix.level);
  const order = raw && raw.hardOrder && raw.hardOrder[raw.round === 2 ? 2 : 1];
  check("hardOrder extended", !!(order && order.length === W.length), order && ("n=" + order.length + " words=" + W.length));
  let prefixOk = !!(order && order.length >= LEGACY_N);
  for (let i = 0; i < LEGACY_N && prefixOk; i++) {
    if ((order[i] | 0) !== (fix.order[i] | 0)) prefixOk = false;
  }
  check("hardOrder prefix 86 kept", prefixOk, order && order.slice(0, 8).join(",") + " vs " + fix.order.slice(0, 8).join(","));
  const liveBatch = (T.batch || []).slice();
  const sameBatch = liveBatch.length === fix.batch.length && liveBatch.every((id, i) => (id | 0) === (fix.batch[i] | 0));
  check("hard batch ids kept", sameBatch, "now=" + liveBatch.join(",") + " old=" + fix.batch.join(","));
  let landDrift = "";
  fix.batch.concat([fix.missId]).forEach((id) => {
    const oldLand = hardLandOf(fix.order, id);
    const newLand = hardLandOf(order, id);
    if (oldLand !== newLand) landDrift = "id " + id + " " + oldLand + "->" + newLand;
  });
  check("hard batch/miss stay on same land", !landDrift, landDrift);
  const missNow = raw && Array.isArray(raw.missIds) ? raw.missIds : [];
  check("hard missed id kept", missNow.indexOf(fix.missId) >= 0, JSON.stringify(missNow));
  const g2 = loadNew(g.storage.dump());
  const raw2 = saveOf(g2);
  const order2 = raw2 && raw2.hardOrder && raw2.hardOrder[raw2.round === 2 ? 2 : 1];
  check("hard reload prefix 86", !!(order2 && fix.order.every((v, i) => (order2[i] | 0) === (v | 0))));
  check("hard reload miss kept", !!(raw2 && raw2.missIds && raw2.missIds.indexOf(fix.missId) >= 0));
  check("hard reload level kept", (g2.sandbox.Trip.level | 0) === (fix.level | 0), "lv=" + g2.sandbox.Trip.level);
}

function testRound2(fix) {
  const g = loadNew(fix.dump);
  const T = g.sandbox.Trip;
  const marks = marksOf(T);
  let lost = "";
  for (let i = 0; i < LEGACY_N; i++) {
    if ((marks[i] | 0) < (fix.marks[i] | 0)) {
      lost = "id " + i + " " + fix.marks[i] + "->" + marks[i];
      break;
    }
  }
  check("round2 old solved marks kept", !lost, lost);
  check("round2 old all 86 still >=1", marks.slice(0, LEGACY_N).every((m) => (m | 0) >= 1));
  check("round2 some old 2 kept", marks.slice(0, LEGACY_N).some((m) => (m | 0) >= 2));
  check("round2 level kept", (T.level | 0) === (fix.level | 0), "lv=" + T.level);
  check("round2 no demotion", (T.round | 0) >= 2, "round=" + T.round);
  check("round2 team kept", JSON.stringify(T.team || []) === JSON.stringify(fix.team), JSON.stringify(T.team));
  check("round2 rare kept", g.storage.getItem(RARE) === fix.rare);
  const g2 = loadNew(g.storage.dump());
  check("round2 reload marks kept", marksOf(g2.sandbox.Trip).slice(0, LEGACY_N).every((m, i) => (m | 0) >= (fix.marks[i] | 0)));
  check("round2 reload no demotion", (g2.sandbox.Trip.round | 0) >= 2, "round=" + g2.sandbox.Trip.round);
}

function testRound3(fix) {
  const g = loadNew(fix.dump);
  const T = g.sandbox.Trip;
  const W = g.sandbox.WORDS || [];
  const topics = g.sandbox.TOPICS || [];
  const newIds = sciIds(W);
  check("round3 old 86 stay 2", marksOf(T).slice(0, LEGACY_N).every((m, i) => (m | 0) >= (fix.marks[i] | 0) && (m | 0) >= 2));
  check("fully clear reopens playable round 2", (T.round | 0) === 2, "round=" + T.round);
  check("new science cards start 0", newIds.length > 0 && newIds.every((id) => (T.marks[id] | 0) === 0), "n=" + newIds.length);
  SCI.forEach((s) => {
    check("new land " + s.land + " labelled", String(topics[s.land] || "") === ("科學第" + s.lesson + "課 " + s.topic), String(topics[s.land] || ""));
    const ids = [];
    for (let i = 0; i < W.length; i++) {
      if (W[i] && (W[i].topics || [])[0] === s.land) ids.push(i);
    }
    const unearned = ids.length > 0 && ids.every((id) => (T.marks[id] | 0) === 0);
    check("new land " + s.land + " unearned", unearned, "n=" + ids.length);
  });
  HUM.forEach((h) => {
    check("humanities land " + h.land + " label", String(topics[h.land] || "") === ("第" + h.lesson + "課 " + h.topic), String(topics[h.land] || ""));
  });
  check("round3 team kept", JSON.stringify(T.team || []) === JSON.stringify(fix.team), JSON.stringify(T.team));
  check("round3 rare kept", g.storage.getItem(RARE) === fix.rare);

  T.move(5);
  const sci = huntSci(T, W);
  check("new science question offered", sci != null, "id=" + sci + " batch=" + (T.batch || []).join(","));
  if (sci == null) return;
  const q = W[sci];
  check("science id prefix", !!(q && String(q.qid || "").indexOf("s") === 0), q && q.qid);
  const before = T.marks[sci] | 0;
  const judged = T.judge(sci, true);
  const after = T.marks[sci] | 0;
  check("science first correct judged", !!(judged && judged.ok), judged && JSON.stringify(judged));
  check("science first win is 1", after === 1, "mark=" + after + " before=" + before + " round=" + T.round);
  check("round stays 2 after first new star", (T.round | 0) === 2, "round=" + T.round);
  check("old 86 stay 2 after first new star", marksOf(T).slice(0, LEGACY_N).every((m) => (m | 0) >= 2));
  const dump = g.storage.dump();
  const g2 = loadNew(dump);
  check("science reload keeps 1 star", (g2.sandbox.Trip.marks[sci] | 0) === 1, "mark=" + g2.sandbox.Trip.marks[sci]);
  const T2 = g2.sandbox.Trip;
  check("reload stays playable round 2", (T2.round | 0) === 2, "round=" + T2.round);
  let guard = 0;
  while ((T2.marks[sci] | 0) < 2 && guard++ < 200) {
    if ((T2.batch || []).indexOf(sci) < 0) {
      const land = (W[sci].topics || [])[0] | 0;
      if ((T2.level | 0) !== land) T2.move(land);
      if ((T2.batch || []).indexOf(sci) < 0) {
        clearBatch(T2);
        if ((T2.batch || []).length && (T2.hold || T2.batch.every((id) => T2.outcome(id)))) T2.advance();
      }
    }
    if ((T2.batch || []).indexOf(sci) >= 0 && !T2.outcome(sci) && !T2.done(sci)) playWin(T2, sci);
    else {
      clearBatch(T2);
      if ((T2.batch || []).length && (T2.hold || T2.batch.every((id) => T2.outcome(id)))) T2.advance();
    }
  }
  check("science second win is 2", (T2.marks[sci] | 0) === 2, "mark=" + T2.marks[sci] + " round=" + T2.round);
  check("old stars unchanged after science play", marksOf(T2).slice(0, LEGACY_N).every((m) => (m | 0) >= 2));
  check("round stays 2 until new cards finish", (T2.round | 0) === 2, "round=" + T2.round);

  check("finish remaining new cards to round 3", finishRound(T2, 3), "round=" + T2.round);
  check("all new science cards reach 2", newIds.every((id) => (T2.marks[id] | 0) === 2), "pending=" + newIds.filter((id) => (T2.marks[id] | 0) !== 2).join(","));
  check("old 86 stay 2 after finishing new cards", marksOf(T2).slice(0, LEGACY_N).every((m) => (m | 0) >= 2));
  check("finished game returns to 3", (T2.round | 0) === 3, "round=" + T2.round);
  const g3 = loadNew(g2.storage.dump());
  const T3 = g3.sandbox.Trip;
  check("reload after finish stays 3", (T3.round | 0) === 3, "round=" + T3.round);
  check("reload after finish keeps all 2 stars", marksOf(T3).length === W.length && marksOf(T3).every((m) => (m | 0) === 2), "n=" + marksOf(T3).length);
  check("reload after finish old 86 stay 2", marksOf(T3).slice(0, LEGACY_N).every((m) => (m | 0) >= 2));
}

function testNewGame() {
  const g = loadNew({ "alpha-hum-v36-nolegacy": "1" });
  const T = g.sandbox.Trip;
  const W = g.sandbox.WORDS || [];
  check("new game words >86", W.length > LEGACY_N, "n=" + W.length);
  check("new game round 1", (T.round | 0) === 1, "round=" + T.round);
  check("new game marks empty", marksOf(T).every((m) => (m | 0) === 0));
  T.move(5);
  const sci = huntSci(T, W);
  check("new game science offered", sci != null, "id=" + sci);
  if (sci == null) return;
  playWin(T, sci);
  check("new game first science star 1", (T.marks[sci] | 0) === 1, "mark=" + T.marks[sci]);
}

function main() {
  const dir = writeOldTree();
  const oldBank = loadBank(fs.readFileSync(path.join(dir, "questions.js"), "utf8"), "c4e1ae5-questions.js");
  check("old fixture 86 questions", oldBank.list.length === LEGACY_N, "n=" + oldBank.list.length);
  check("old fixture deck p5-hum", String(oldBank.deck.id || "") === DECK_ID);
  const oldBoot = loadOld(dir);
  check("old VM boot 86 words", (oldBoot.sandbox.WORDS || []).length === LEGACY_N, "n=" + (oldBoot.sandbox.WORDS || []).length);
  check("old save key", !!oldBoot.storage.getItem(MAIN));

  const hard = makeHardMid(dir);
  const r2 = makeRound2(dir);
  const r3 = makeRound3(dir);

  const ready = builtTarget();
  if (!ready.ok) {
    console.error("NOT READY " + TARGET + " :: " + ready.why);
    console.error("Old 5.20 VM fixtures generated. Upgrade checks skipped.");
    if (fails.length) {
      console.error("FAILED " + fails.length);
      fails.forEach((f) => console.error(" - " + f));
      process.exit(1);
    }
    process.exit(2);
  }

  check("stable main key", ready.html.indexOf(MAIN) >= 0 && ready.html.indexOf("alpha-hum-demo-") < 0);
  check("hw key stays", ready.html.indexOf(HW) >= 0);
  testHardMid(hard);
  testRound2(r2);
  testRound3(r3);
  testNewGame();

  if (fails.length) {
    console.error("FAILED " + fails.length);
    fails.forEach((f) => console.error(" - " + f));
    process.exit(1);
  }
  console.log("ALL PASS");
}

main();
