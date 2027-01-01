"use strict";

/**
 * Alpha P5 combined humanities + science bank regression (deck 5.26).
 * Node VM only. No browser. No repo writes. No real player saves.
 *
 *   node tests/alpha-science-bank.cjs
 *
 * Original 86 humanities records stay first, hashed from:
 *   git show c4e1ae5:alpha-humanities/questions.js
 * Science topics append on lands 5-9. Deck id stays p5-hum.
 * Science question counts are not assumed.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const ALPHA_VER = "5.26";
const ALPHA_HUB_VER = "5.27";
const ORIGIN = "c4e1ae5";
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

function loadBank(src, filename) {
  const sandbox = { window: {} };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(src, sandbox, { filename: filename || "questions.js" });
  return {
    deck: sandbox.window.AlphaDeck || {},
    list: Array.isArray(sandbox.window.AlphaQuestions) ? sandbox.window.AlphaQuestions : [],
  };
}

function loadGame(qsrc, gsrc) {
  const sandbox = { window: {}, console };
  sandbox.window.window = sandbox.window;
  sandbox.window.console = console;
  vm.runInNewContext(qsrc, sandbox, { filename: "questions.js" });
  vm.runInNewContext(gsrc, sandbox, { filename: "game.js" });
  return sandbox.window;
}

function canon(q) {
  return {
    id: String(q && q.id != null ? q.id : ""),
    topic: String(q && q.topic != null ? q.topic : ""),
    title: String(q && q.title != null ? q.title : ""),
    source: q && q.source != null ? String(q.source) : "",
    note: q && q.note != null ? String(q.note) : "",
    parts: Array.isArray(q && q.parts) ? q.parts.map(String) : [],
    answers: Array.isArray(q && q.answers) ? q.answers.map(String) : [],
  };
}

function recordHash(list) {
  return crypto.createHash("sha256").update(JSON.stringify((list || []).map(canon))).digest("hex");
}

function blanksOf(list) {
  let n = 0;
  (list || []).forEach((q) => {
    n += Array.isArray(q && q.answers) ? q.answers.length : 0;
  });
  return n;
}

function sameRecord(a, b) {
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

function humLabel(spec) {
  return "第" + spec.lesson + "課 " + spec.topic;
}
function sciLabel(spec) {
  return "科學第" + spec.lesson + "課 " + spec.topic;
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
function loadHtml(htmlPath, storageDump, before) {
  const html = fs.readFileSync(htmlPath, "utf8");
  const scripts = extractScripts(html);
  const wordsSrc = pickScript(scripts, "root.WORDS = WORDS");
  const tripSrc = pickScript(scripts, "root.Trip = Trip");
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

function originalBank() {
  const src = execFileSync("git", ["show", ORIGIN + ":alpha-humanities/questions.js"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return { src, bank: loadBank(src, "c4e1ae5-questions.js") };
}

function testBank(orig, cur) {
  check("original 86 records", orig.list.length === 86, "n=" + orig.list.length);
  check("original 219 blanks", blanksOf(orig.list) === 219, "blanks=" + blanksOf(orig.list));
  check("deck id stays p5-hum", String(cur.deck.id || "") === DECK_ID, String(cur.deck.id || ""));
  check("deck not trial", cur.deck.trial !== true);
  check("deck label", String(cur.deck.label || "") === DECK_LABEL, String(cur.deck.label || ""));
  check("combined bank longer than 86", cur.list.length > 86, "n=" + cur.list.length);

  const first = cur.list.slice(0, 86);
  const origHash = recordHash(orig.list);
  const firstHash = recordHash(first);
  check("original 86 exact record hash", firstHash === origHash, firstHash + " vs " + origHash);
  check("original 86 blanks stay 219", blanksOf(first) === 219, "blanks=" + blanksOf(first));

  let mismatch = "";
  for (let i = 0; i < 86; i++) {
    if (!sameRecord(orig.list[i], cur.list[i])) {
      mismatch = "index " + i + " " + (cur.list[i] && cur.list[i].id);
      break;
    }
  }
  check("original 86 exact records and indices", !mismatch, mismatch);

  const seenId = {};
  const seenTitle = {};
  orig.list.forEach((q) => {
    seenId[String(q.id)] = 1;
    seenTitle[String(q.title)] = 1;
  });

  const sciRows = cur.list.slice(86);
  check("science rows appended", sciRows.length > 0, "n=" + sciRows.length);
  const sciCounts = {};
  SCI.forEach((s) => { sciCounts[s.topic] = 0; });
  let orderAt = 0;
  sciRows.forEach((q, i) => {
    const id = String(q && q.id || "");
    const topic = String(q && q.topic || "");
    const answers = Array.isArray(q && q.answers) ? q.answers : [];
    const spec = SCI.find((s) => s.topic === topic);
    if (!spec) fail("science unknown topic", "row " + (86 + i) + " " + topic);
    else {
      sciCounts[topic] += 1;
      const specAt = SCI.indexOf(spec);
      if (specAt < orderAt) fail("science topic order", id + " " + topic);
      orderAt = Math.max(orderAt, specAt);
      if (id.indexOf("s" + spec.lesson + "-") !== 0) fail("science id prefix", id);
    }
    if (seenId[id]) fail("duplicate id", id);
    seenId[id] = 1;
    const title = String(q && q.title || "").trim();
    if (!title) fail("blank science title", id);
    if (seenTitle[title]) fail("duplicate title", title);
    seenTitle[title] = 1;
    if (answers.length < 2 || answers.length > 3) fail("science 2-3 blanks", id + " n=" + answers.length);
    if (!Array.isArray(q.parts) || q.parts.length !== answers.length + 1) fail("science parts", id);
  });
  SCI.forEach((s) => {
    check("science topic present " + s.topic, sciCounts[s.topic] > 0, "n=" + sciCounts[s.topic]);
  });
  HUM.forEach((h) => {
    const n = first.filter((q) => q && q.topic === h.topic).length;
    check("humanities topic stays " + h.topic, n > 0, "n=" + n);
  });
}

function testWords(origList, root) {
  const Hum = root.AlphaHum;
  check("AlphaHum.buildWords", !!(Hum && typeof Hum.buildWords === "function"));
  if (!Hum || typeof Hum.buildWords !== "function") return;
  check("officialDeck by id p5-hum", Hum.officialDeck && Hum.officialDeck() === true);
  check("save prefix stays alpha-hum-", Hum.keyPrefix && Hum.keyPrefix() === "alpha-hum-");

  const lands = Hum.landTopics ? Hum.landTopics() : [];
  HUM.forEach((h) => {
    check("humanities land label " + h.land, lands[h.land] === humLabel(h), String(lands[h.land] || ""));
  });
  SCI.forEach((s) => {
    check("science land label " + s.land, lands[s.land] === sciLabel(s), String(lands[s.land] || ""));
  });
  check("land 10 unused", !lands[10], String(lands[10] || ""));

  const origRoot = loadGame(
    execFileSync("git", ["show", ORIGIN + ":alpha-humanities/questions.js"], { cwd: ROOT, encoding: "utf8" }),
    execFileSync("git", ["show", ORIGIN + ":alpha-humanities/game.js"], { cwd: ROOT, encoding: "utf8" })
  );
  const origWords = origRoot.AlphaHum.buildWords(origList);
  const words = Hum.buildWords(root.AlphaQuestions);
  check("built words keep original 86 first", words.length > 86 && origWords.length === 86, "now=" + words.length);

  let drift = "";
  for (let i = 0; i < 86; i++) {
    const a = origWords[i];
    const b = words[i];
    if (!b || b.id !== i || b.qid !== a.qid || b.pet !== a.pet || String((b.topics || [])[0]) !== String((a.topics || [])[0])) {
      drift = "index " + i + " qid=" + (b && b.qid) + " pet=" + (b && b.pet) + " land=" + (b && b.topics);
      break;
    }
  }
  check("original 86 lands/pet/qid stay", !drift, drift);

  SCI.forEach((s) => {
    const rows = words.filter((w) => w && w.topic === s.topic);
    const landOk = rows.length > 0 && rows.every((w) => (w.topics || [])[0] === s.land);
    check("science land " + s.land + " " + s.topic, landOk, "n=" + rows.length);
    rows.forEach((w) => {
      if (w.id < 86) fail("science index before 86", w.qid);
      if (w.pet !== w.id % 7) fail("science pet", w.qid + " pet=" + w.pet);
    });
  });
}

function testOldSave(origList, qsrc, gsrc) {
  const htmlPath = path.join(ROOT, "alpha-humanities", "index.html");
  if (!fs.existsSync(htmlPath)) {
    fail("built html missing", htmlPath);
    return;
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  check("stable url file", html.indexOf("alpha-hum-v36") >= 0 && html.indexOf("alpha-hum-demo-v36") < 0);
  check("game version " + ALPHA_VER, html.indexOf(">" + ALPHA_VER + "</span>") >= 0 && html.indexOf('badge.textContent = "' + ALPHA_VER + '"') >= 0);

  const titles = origList.map((q) => String(q.title));
  const marks = titles.map((_, i) => (i === 0 ? 1 : i === 85 ? 2 : 0));
  const seed = {
    "alpha-hum-v36": JSON.stringify({
      mode: "easy",
      level: 0,
      wave: 0,
      round: 1,
      marks,
      words: titles,
      team: [],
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
    }),
    "alpha-hum-v36-nolegacy": "1",
    "alpha-hum-v36-hw": JSON.stringify({ v: 1, words: { [titles[0]]: 1, [titles[85]]: 2 } }),
  };
  const g = loadHtml(htmlPath, seed, [qsrc, gsrc]);
  const W = g.sandbox.WORDS || [];
  const T = g.sandbox.Trip;
  check("old save words longer than 86", W.length > 86, "n=" + W.length);
  check("old save qid 0", W[0] && W[0].qid === origList[0].id, W[0] && W[0].qid);
  check("old save qid 85", W[85] && W[85].qid === origList[85].id, W[85] && W[85].qid);
  check("old save pet 0", W[0] && W[0].pet === 0, W[0] && String(W[0].pet));
  check("old save pet 85", W[85] && W[85].pet === 85 % 7, W[85] && String(W[85].pet));
  check("old save mark 0", T && (T.marks[0] | 0) >= 1, T && String(T.marks[0]));
  check("old save mark 85", T && (T.marks[85] | 0) >= 2, T && String(T.marks[85]));
  if (W.length > 86) {
    check("new science card starts unmarked", (T.marks[86] | 0) === 0, String(T.marks[86]));
    check("science word index 86", W[86] && String(W[86].qid || "").indexOf("s") === 0, W[86] && W[86].qid);
  }
}

function main() {
  const origPack = originalBank();
  const orig = origPack.bank;
  const qsrc = fs.readFileSync(path.join(ROOT, "alpha-humanities", "questions.js"), "utf8");
  const gsrc = fs.readFileSync(path.join(ROOT, "alpha-humanities", "game.js"), "utf8");
  const cur = loadBank(qsrc);
  testBank(orig, cur);
  const root = loadGame(qsrc, gsrc);
  testWords(orig.list, root);
  testOldSave(orig.list, qsrc, gsrc);

  const hub = fs.readFileSync(path.join(ROOT, "Alpha_Learn.html"), "utf8");
  check("hub stable URL", hub.indexOf('href="./alpha-humanities/index.html"') >= 0);
  check("hub version " + ALPHA_HUB_VER, hub.indexOf("Ver." + ALPHA_HUB_VER) >= 0 && hub.indexOf('content="' + ALPHA_HUB_VER + '"') >= 0);

  if (fails.length) {
    console.error("FAILED " + fails.length);
    fails.forEach((f) => console.error(" - " + f));
    process.exit(1);
  }
  console.log("ALL PASS");
}

main();
