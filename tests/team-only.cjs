"use strict";

/**
 * Node VM regression: team-only care for both adventure games.
 * Real built HTML. Fake Date / localStorage. No browser, no repo writes.
 *
 *   node tests/team-only.cjs
 *
 * After Alpha source changes: node alpha-humanities/build.cjs
 * then rerun this file and tests/pet-care.cjs.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const nodeCrypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const HOUR = 3600000;
const ENERGY_H = 13 / 0.67;
const EPS = 0.75;
const STALE = ["邀請同行", "收養出隊", "收養留喺屋企", "暫時唔收養", "領養／組隊", "頭 3 隻新朋友會自動加入"];
const STALE_CTRL = ["回家", "屋企", "收養", "出隊", "邀請同行"];

const GAMES = [
  { id: "karson", rel: path.join("word-adventure", "index.html"), careKey: "xiaolong-v36-care", tripKey: "xiaolong-v36" },
  { id: "alpha", rel: path.join("alpha-humanities", "index.html"), careKey: "alpha-hum-v36-care", tripKey: "alpha-hum-v36" }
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
  if (ok) pass(name);
  else fail(name, detail);
  return !!ok;
}
function note(s) { console.log("NOTE", s); }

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
function injectCare(src) {
  const needle = "root.Care = {";
  const i = src.indexOf(needle);
  if (i < 0) throw new Error("missing Care export");
  const extra =
    "feedOne: typeof feedOne==='function'?feedOne:null, " +
    "feedAll: typeof feedAll==='function'?feedAll:null, " +
    "fillAll: typeof fillAllAdopted==='function'?fillAllAdopted:null, " +
    "fillCost: typeof fillCost==='function'?fillCost:null, " +
    "teamIds: typeof tripTeam==='function'?tripTeam:null, " +
    "sendOut: typeof sendOut==='function'?sendOut:null, " +
    "sendHome: typeof sendHome==='function'?sendHome:null, " +
    "joinTeam: typeof joinTeam==='function'?joinTeam:null, " +
    "leaveTeam: typeof leaveTeam==='function'?leaveTeam:null, ";
  return src.slice(0, i) + "root.Care = {" + extra + src.slice(i + needle.length);
}

function makeStorage(seed) {
  const map = new Map(seed ? Object.entries(seed) : []);
  return {
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
    key(i) { return Array.from(map.keys())[i] || null; },
    get length() { return map.size; },
    dump() {
      const o = {};
      map.forEach((v, k) => { o[k] = v; });
      return o;
    }
  };
}
function localMs(y, m, d, h, min) {
  return new Date(y, m - 1, d, h, min || 0, 0, 0).getTime();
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
function teamOf(g) {
  return (g.trip.team || []).map((n) => n | 0);
}
function sameTeam(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if ((a[i] | 0) !== (b[i] | 0)) return false;
  return true;
}

function makeDom() {
  const byId = Object.create(null);
  function El(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.attributes = {};
    this.className = "";
    this.id = "";
    this.textContent = "";
    this._html = "";
    this._listeners = {};
    this.width = 0;
    this.height = 0;
    this.scrollTop = 0;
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
    if (k === "id") {
      this.id = String(v);
      byId[this.id] = this;
    }
  };
  El.prototype.getAttribute = function (k) {
    if (k === "id") return this.id || null;
    return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
  };
  El.prototype.appendChild = function (c) {
    if (!c) return c;
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this;
    this.children.push(c);
    if (c.id) byId[c.id] = c;
    return c;
  };
  El.prototype.removeChild = function (c) {
    const i = this.children.indexOf(c);
    if (i >= 0) this.children.splice(i, 1);
    if (c) c.parentNode = null;
    return c;
  };
  El.prototype.addEventListener = function (type, fn) {
    (this._listeners[type] || (this._listeners[type] = [])).push(fn);
  };
  El.prototype.removeEventListener = function () {};
  El.prototype.click = function () {
    const list = this._listeners.click || [];
    for (let i = 0; i < list.length; i++) list[i]({ target: this, preventDefault() {}, stopPropagation() {} });
  };
  El.prototype.contains = function (n) {
    if (n === this) return true;
    for (let i = 0; i < this.children.length; i++) if (this.children[i].contains(n)) return true;
    return false;
  };
  El.prototype.closest = function (sel) {
    let n = this;
    while (n) {
      if (matchSel(n, sel)) return n;
      n = n.parentNode;
    }
    return null;
  };
  El.prototype.querySelector = function (sel) {
    const all = this.querySelectorAll(sel);
    return all[0] || null;
  };
  El.prototype.querySelectorAll = function (sel) {
    const out = [];
    walk(this, (n) => { if (n !== this && matchSel(n, sel)) out.push(n); });
    return out;
  };
  El.prototype.getContext = function () {
    return { clearRect() {}, drawImage() {}, fillRect() {}, save() {}, restore() {}, beginPath() {}, arc() {}, fill() {} };
  };
  Object.defineProperty(El.prototype, "innerHTML", {
    get() { return this._html; },
    set(v) {
      this._html = String(v == null ? "" : v);
      this.children.forEach((c) => { c.parentNode = null; });
      this.children = [];
      this.textContent = this._html.replace(/<[^>]+>/g, "");
    }
  });
  function walk(n, fn) {
    fn(n);
    (n.children || []).forEach((c) => walk(c, fn));
  }
  function matchSel(n, sel) {
    if (!n || !sel) return false;
    if (sel[0] === ".") return n.classList.contains(sel.slice(1));
    if (sel[0] === "#") return n.id === sel.slice(1);
    if (sel[0] === "[") {
      const m = sel.match(/^\[([^=\]]+)(?:=\"([^\"]*)\")?\]$/);
      if (!m) return false;
      const got = n.getAttribute(m[1]);
      return m[2] == null ? got != null : got === m[2];
    }
    return n.tagName === sel.toUpperCase();
  }
  const document = {
    readyState: "complete",
    hidden: false,
    body: new El("body"),
    documentElement: new El("html"),
    head: new El("head"),
    getElementById(id) { return byId[id] || null; },
    createElement(tag) { return new El(tag); },
    querySelector(sel) { return this.body.querySelector(sel) || this.head.querySelector(sel); },
    querySelectorAll(sel) { return this.body.querySelectorAll(sel); },
    addEventListener() {},
    removeEventListener() {}
  };
  document.body.id = "body";
  byId.body = document.body;
  return { document, byId, El };
}

function collectText(node, out) {
  if (!node) return out;
  if (node.textContent) out.push(String(node.textContent));
  (node.children || []).forEach((c) => collectText(c, out));
  return out;
}
function allButtons(node, out) {
  if (!node) return out;
  if (node.tagName === "BUTTON") out.push(node);
  (node.children || []).forEach((c) => allButtons(c, out));
  return out;
}
function findButton(root, pred) {
  const btns = allButtons(root, []);
  for (let i = 0; i < btns.length; i++) if (pred(btns[i], String(btns[i].textContent || ""))) return btns[i];
  return null;
}
function panelText(g) {
  const modal = g.document.getElementById("careModal");
  return collectText(modal, []).join("\n");
}

function loadGame(game, opts) {
  opts = opts || {};
  const html = fs.readFileSync(path.join(ROOT, game.rel), "utf8");
  const src = injectCare(pickScript(html, "root.Care = {"));
  const storage = opts.storage || makeStorage(opts.seed);
  const clock = opts.clock || { now: localMs(2026, 6, 1, 9, 0) };
  const rng = opts.rng || { queue: [], fallback: 0.99 };
  const trip = opts.trip || {
    team: [],
    marks: Array(399).fill(0),
    mode: "easy",
    setTeam(arr) { this.team = (arr || []).map((n) => n | 0); }
  };
  const FakeDate = makeDate(() => clock.now);
  const math = Object.create(Math);
  math.random = function () {
    if (rng.queue.length) return rng.queue.shift();
    return rng.fallback;
  };
  const dom = makeDom();
  const sandbox = {
    console, Math: math, JSON, parseInt, parseFloat, isFinite, isNaN,
    Infinity, NaN, undefined, Array, Object, String, Number, Boolean,
    RegExp, Error, TypeError, Promise, Map, Set, Uint8Array, ArrayBuffer,
    Date: FakeDate,
    crypto: nodeCrypto.webcrypto,
    TextEncoder, TextDecoder,
    btoa: typeof btoa === "function" ? btoa : function (s) { return Buffer.from(s, "binary").toString("base64"); },
    atob: typeof atob === "function" ? atob : function (s) { return Buffer.from(s, "base64").toString("binary"); },
    setTimeout(fn) { if (typeof fn === "function") fn(); return 0; },
    clearTimeout() {},
    setInterval() { return 0; },
    clearInterval() {},
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    localStorage: storage,
    document: dom.document,
    addEventListener() {},
    removeEventListener() {},
    Trip: trip
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: game.id + "-care.js", timeout: 8000 });
  return { sandbox, storage, clock, rng, trip, Care: sandbox.Care, game, html, document: dom.document };
}
function reloadGame(prev) {
  return loadGame(prev.game, {
    storage: makeStorage(prev.storage.dump()),
    clock: prev.clock,
    rng: prev.rng,
    trip: {
      team: (prev.trip.team || []).slice(),
      marks: (prev.trip.marks || []).slice(),
      mode: prev.trip.mode || "easy",
      setTeam(arr) { this.team = (arr || []).map((n) => n | 0); }
    }
  });
}
function tickAt(g, ms) {
  g.clock.now = ms;
  g.Care.tick();
}
function snap(g, pet) {
  const st = parseJson(g.storage, g.game.careKey);
  return {
    state: st,
    rec: petRec(st, pet),
    team: teamOf(g),
    mark: g.trip.marks[pet] | 0,
    food: st ? (st.food | 0) : 0
  };
}
function seedPets(game, pets, team, extra) {
  extra = extra || {};
  const now = extra.now || localMs(2026, 6, 1, 9, 0);
  const recs = {};
  pets.forEach((p) => {
    recs[p.id] = {
      alive: true,
      seen: true,
      energy: p.energy == null ? 100 : p.energy,
      hp: p.hp == null ? 100 : p.hp,
      badge: p.badge || "",
      gone: "",
      fleeRoll: p.fleeRoll == null ? null : p.fleeRoll,
      hp0: p.hp0 == null ? null : p.hp0
    };
  });
  const seed = {};
  seed[game.careKey] = JSON.stringify({
    food: extra.food == null ? 20 : extra.food,
    pets: recs,
    bag: extra.bag || [],
    lastTick: extra.lastTick || now,
    seeded: true,
    heroId: extra.heroId == null ? -1 : extra.heroId,
    swaps: extra.swaps || 0,
    careV: extra.careV == null ? 3 : extra.careV,
    left: []
  });
  const marks = Array(399).fill(0);
  pets.forEach((p) => { marks[p.id] = p.mark == null ? 1 : p.mark; });
  return {
    seed,
    clock: { now },
    trip: {
      team: (team || []).slice(),
      marks,
      mode: "easy",
      setTeam(arr) { this.team = (arr || []).map((n) => n | 0); }
    }
  };
}

function publicJoin(g, pet) {
  const C = g.Care || {};
  if (typeof C.join === "function") return C.join(pet);
  if (typeof C.joinTeam === "function") return C.joinTeam(pet);
  return null;
}
function publicLeave(g, pet) {
  const C = g.Care || {};
  if (typeof C.leave === "function") return C.leave(pet);
  if (typeof C.leaveTeam === "function") return C.leaveTeam(pet);
  return null;
}
function openPanel(g, pet) {
  if (!g.Care || typeof g.Care.panel !== "function") return false;
  try { g.Care.panel(pet); } catch (e) { return false; }
  return !!g.document.getElementById("careModal");
}
function closePanel(g) {
  const modal = g.document.getElementById("careModal");
  if (!modal) return;
  const closeBtn = findButton(modal, (b) => (b.getAttribute("aria-label") || "").indexOf("關閉") >= 0 || b.textContent === "✕");
  if (closeBtn) closeBtn.click();
}
function clickJoinControl(g) {
  const modal = g.document.getElementById("careModal");
  const btn = findButton(modal, (b, t) => t.indexOf("加入隊伍") >= 0);
  if (btn) { btn.click(); return true; }
  return false;
}
async function uiJoin(g, pet) {
  const before = teamOf(g);
  const api = publicJoin(g, pet);
  if (api && api.ok && teamOf(g).indexOf(pet) >= 0) return { how: "api", team: teamOf(g), api };
  if (api && api.needSwap) return { how: "needSwap", before, team: teamOf(g), api };
  openPanel(g, pet);
  clickJoinControl(g);
  return { how: "ui", before, team: teamOf(g), text: panelText(g), api };
}
async function uiLeave(g, pet) {
  const api = publicLeave(g, pet);
  if (api && teamOf(g).indexOf(pet) < 0) return true;
  openPanel(g, pet);
  const modal = g.document.getElementById("careModal");
  const btn = findButton(modal, (b, t) => t === "退出隊伍");
  if (!btn) return false;
  btn.click();
  return teamOf(g).indexOf(pet) < 0;
}

function scanHtml(game, html) {
  const care = pickScript(html, "root.Care = {");
  const prize = extractScripts(html).find((s) => s.indexOf("root.Prize = {") >= 0) || "";
  check(game.id + " win control is 加入隊伍", /id="inviteBtn"[^>]*>加入隊伍</.test(html),
    html.indexOf("邀請同行") >= 0 ? "still 邀請同行" : "missing 加入隊伍 on inviteBtn");
  check(game.id + " album owned card has 加入隊伍", prize.indexOf('">加入隊伍</button>') >= 0 || prize.indexOf(">加入隊伍</button>") >= 0,
    "album still missing 加入隊伍");
  check(game.id + " 寵物屋 title remains", care.indexOf("寵物屋") >= 0);
  STALE.forEach((s) => {
    check(game.id + " stale text gone: " + s, html.indexOf(s) < 0, "found " + s);
  });
  STALE_CTRL.forEach((s) => {
    const quoted = care.indexOf('"' + s + '"') >= 0 || care.indexOf("'" + s + "'") >= 0;
    check(game.id + " Care stale control/text gone: " + s, !quoted, quoted ? "Care still has " + s : "");
  });
  check(game.id + " Care uses 退出隊伍", care.indexOf('"退出隊伍"') >= 0, "missing 退出隊伍");
  check(game.id + " public join/leave/confirmSwap", html.indexOf("join: joinTeam") >= 0 && html.indexOf("leave: leaveTeam") >= 0 && html.indexOf("confirmSwap: confirmSwap") >= 0);
  check(game.id + " no AUTO_ADOPT", care.indexOf("AUTO_ADOPT") < 0, "AUTO_ADOPT still present");
  check(game.id + " Care.win does not autoAdopt", care.indexOf("autoAdopt: auto") < 0 && care.indexOf("autoAdopt:auto") < 0);
  check(game.id + " save keys unchanged", html.indexOf(game.careKey) >= 0 && html.indexOf('var KEY = "' + game.tripKey + '"') >= 0,
    game.careKey + " / " + game.tripKey);
}

function testUnrelated(game, html) {
  const care = pickScript(html, "root.Care = {");
  check(game.id + " day/night constants stay", /var DAY_H = 9/.test(care) && /var NIGHT_H = 22/.test(care));
  check(game.id + " slower energy, original HP", care.includes("var ENERGY_H = 13 / 0.67;") && /var HP_H = 13/.test(care));
  check(game.id + " fleeRoll stays", care.indexOf("fleeRoll") >= 0);
  check(game.id + " hero swap stays", typeof html === "string" && html.indexOf("確認更換") >= 0 && html.indexOf("確定換主角？") >= 0);
  check(game.id + " album retract stays", html.indexOf("winUndoBtn") >= 0 && html.indexOf("data-pz-undo") >= 0);
  if (game.id === "karson") {
    check("karson storage stays xiaolong", html.indexOf("xiaolong-v36-care") >= 0 && html.indexOf("alpha-hum-") < 0);
  } else {
    check("alpha official keys stay", html.indexOf("alpha-hum-v36-care") >= 0 && html.indexOf("alpha-hum-demo-v36") < 0);
    check("alpha separate from karson keys", html.indexOf("xiaolong-v36") < 0);
    const qsrc = fs.readFileSync(path.join(ROOT, "alpha-humanities", "questions.js"), "utf8");
    const sandbox = { window: {}, console };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(qsrc, sandbox);
    const list = sandbox.AlphaQuestions || [];
    let firstBlanks = 0;
    list.slice(0, 86).forEach((q) => { firstBlanks += (q.answers || []).length; });
    const deck = sandbox.AlphaDeck || {};
    check(
      "alpha official bank keeps first 86/219",
      list.length > 86 && firstBlanks === 219 && String(deck.id || "") === "p5-hum" && String(deck.label || "") === "小五人文科及科學",
      "q=" + list.length + " firstBlanks=" + firstBlanks + " id=" + deck.id + " label=" + deck.label
    );
    check("alpha built words stay from questions", html.indexOf("root.AlphaQuestions") >= 0 || html.indexOf("AlphaHum.buildWords") >= 0);
  }
}

async function testWinNoAuto(game) {
  const pet = 30;
  const g = loadGame(game, { clock: { now: localMs(2026, 6, 1, 9, 0) } });
  g.trip.marks[pet] = 1;
  const ret = g.Care.win(pet);
  const s = snap(g, pet);
  check(game.id + " win does not auto-join team", s.team.indexOf(pet) < 0, "team=" + JSON.stringify(s.team) + " ret=" + JSON.stringify(ret));
  check(game.id + " win does not auto-replace", s.team.length === 0, "team=" + JSON.stringify(s.team));
  check(game.id + " win keeps earned mark", s.mark >= 1, "mark=" + s.mark);
  check(game.id + " win autoAdopt false", !ret || !ret.autoAdopt, JSON.stringify(ret));
}

async function testJoinUnderThree(game) {
  const a = 31, b = 32;
  const g = loadGame(game, seedPets(game, [{ id: a }, { id: b }], [a]));
  const joined = await uiJoin(g, b);
  check(game.id + " under three 加入隊伍 directly joins", teamOf(g).indexOf(b) >= 0 && teamOf(g).length === 2 && !(joined.api && joined.api.needSwap),
    "team=" + JSON.stringify(teamOf(g)) + " how=" + joined.how + " api=" + JSON.stringify(joined.api));
  check(game.id + " under three keeps existing slot", teamOf(g)[0] === a, "team=" + JSON.stringify(teamOf(g)));
}

async function testFullTeamSwapFlow(game) {
  const ids = [40, 41, 42, 43];
  const g = loadGame(game, seedPets(game, ids.map((id) => ({ id, energy: 80, hp: 90 })), [40, 41, 42]));
  const before = teamOf(g).slice();
  const joinRet = publicJoin(g, 43);
  check(game.id + " at three join asks swap, no auto-replace", !!(joinRet && joinRet.needSwap) && sameTeam(teamOf(g), before),
    "ret=" + JSON.stringify(joinRet) + " team=" + JSON.stringify(teamOf(g)));
  openPanel(g, 43);
  check(game.id + " at three 加入隊伍 opens 寵物屋", !!g.document.getElementById("careModal"));
  check(game.id + " at three does not auto-replace", sameTeam(teamOf(g), before), "team=" + JSON.stringify(teamOf(g)));

  const teammateBtn = findButton(g.document.getElementById("careModal"), (b, t) => t === "寵物 41");
  check(game.id + " swap lists specific teammate", !!teammateBtn, panelText(g).slice(0, 180));
  if (teammateBtn) teammateBtn.click();
  check(game.id + " picking teammate does not swap yet", sameTeam(teamOf(g), before),
    "team=" + JSON.stringify(teamOf(g)) + " text=" + panelText(g).slice(0, 160));

  const cancel = findButton(g.document.getElementById("careModal"), (b, t) => t === "取消");
  check(game.id + " full team shows 取消", !!cancel, panelText(g).slice(0, 160));
  if (cancel) cancel.click();
  check(game.id + " 取消 leaves team unchanged", sameTeam(teamOf(g), before), "team=" + JSON.stringify(teamOf(g)));

  openPanel(g, 43);
  const mate = findButton(g.document.getElementById("careModal"), (b, t) => t === "寵物 41");
  if (mate) mate.click();
  closePanel(g);
  check(game.id + " close/back leaves team unchanged", sameTeam(teamOf(g), before), "team=" + JSON.stringify(teamOf(g)));

  openPanel(g, 43);
  const mate2 = findButton(g.document.getElementById("careModal"), (b, t) => t === "寵物 41");
  if (mate2) mate2.click();
  const confirm = findButton(g.document.getElementById("careModal"), (b, t) => t === "確認");
  check(game.id + " separate confirmation exists", !!confirm, panelText(g).slice(0, 180));
  if (confirm) confirm.click();
  const after = teamOf(g);
  check(game.id + " confirm swaps only chosen slot", after[0] === 40 && after[2] === 42 && after.indexOf(43) >= 0 && after.indexOf(41) < 0 && after.length === 3,
    "team=" + JSON.stringify(after));
}

function testSlotEnergy(game) {
  const pets = [
    { id: 40, energy: 0, hp: 84 },
    { id: 41, energy: 12.5, hp: 97 },
    { id: 42, energy: 45, hp: 66 },
    { id: 43, energy: 100, hp: 39, badge: "balloon", mark: 2 },
    { id: 44, energy: 100, hp: 79 },
    { id: 45, energy: 100, hp: 56 }
  ];
  const start = (team) => loadGame(game, seedPets(game, pets, team, { food: 40 }));
  const expect = (g, pet, energy, label) => {
    const s = snap(g, pet);
    check(game.id + " " + label, s.team.includes(pet) && s.rec.energy === energy,
      "team=" + s.team + " energy=" + s.rec.energy + " expected=" + energy);
  };
  let g = start([40, 41, 42]);
  expect(g, 41, 12.5, "legacy slot keeps fractional energy");
  g.Care.confirmSwap(40, 43);
  expect(g, 43, 0, "full bench pet inherits zero");
  const old = snap(g, 43);
  check(game.id + " swap keeps incoming HP, badge, card and food",
    old.rec.hp === 39 && old.rec.badge === "balloon" && old.mark === 2 && old.food === 40);
  expect(g, 41, 12.5, "first untouched slot");
  expect(g, 42, 45, "second untouched slot");
  g = reloadGame(g);
  expect(g, 43, 0, "zero inherited after reload");
  g.Care.feedOne(43);
  expect(g, 43, 5, "feed once after swap");
  g.Care.confirmSwap(43, 40);
  expect(g, 40, 5, "return swap keeps fed energy");
  g.Care.confirmSwap(40, 44);
  expect(g, 44, 5, "third swap no refill");
  check(game.id + " only feeding costs food", snap(g, 44).food === 39);
  g = start([40, 41]);
  publicLeave(g, 41);
  publicLeave(g, 40);
  g = reloadGame(g);
  publicJoin(g, 43);
  expect(g, 43, 12.5, "first vacancy before fresh slot");
  publicJoin(g, 43);
  g = reloadGame(g);
  publicJoin(g, 44);
  expect(g, 44, 0, "second vacancy survived duplicate join and reload");
  publicJoin(g, 45);
  expect(g, 45, 100, "never occupied slot starts normally");
  g = start([40, 41, 42]);
  check(game.id + " hero promotion succeeds", g.Care.swap(40));
  g = reloadGame(g);
  publicJoin(g, 43);
  expect(g, 43, 0, "vacancy after hero promotion retained");
}

async function testLeaveKeepsData(game) {
  const pet = 44;
  const g = loadGame(game, seedPets(game, [
    { id: pet, energy: 61, hp: 72, badge: "sticker", mark: 2 }
  ], [pet], { food: 9 }));
  const before = snap(g, pet);
  const left = await uiLeave(g, pet);
  const after = snap(g, pet);
  check(game.id + " 退出隊伍 returns to collection", left && after.team.indexOf(pet) < 0, "left=" + left + " team=" + JSON.stringify(after.team));
  check(game.id + " leave keeps mark/card", after.mark === 2, "mark=" + after.mark);
  check(game.id + " leave keeps energy/HP/badge", after.rec && near(after.rec.energy, 61) && near(after.rec.hp, 72) && after.rec.badge === "sticker",
    after.rec ? JSON.stringify(after.rec) : "no rec");
  check(game.id + " leave costs no food", after.food === before.food, "food " + before.food + " -> " + after.food);
  check(game.id + " leave keeps alive record", after.rec && after.rec.alive !== false, after.rec ? ("alive=" + after.rec.alive) : "no rec");
}

async function testBenchFrozenAndRejoin(game) {
  const teamPet = 50, bench = 51;
  const g = loadGame(game, seedPets(game, [
    { id: teamPet, energy: 100, hp: 100 },
    { id: bench, energy: 64, hp: 71, badge: "balloon" }
  ], [teamPet]));
  tickAt(g, localMs(2026, 6, 1, 15, 30));
  const midTeam = snap(g, teamPet);
  const midBench = snap(g, bench);
  const expectEn = 100 - (6.5 * 100 / ENERGY_H);
  check(game.id + " active team drains 6.5h", midTeam.rec && near(midTeam.rec.energy, expectEn),
    midTeam.rec ? ("en=" + midTeam.rec.energy) : "no rec");
  check(game.id + " bench stays frozen", midBench.rec && near(midBench.rec.energy, 64) && near(midBench.rec.hp, 71),
    midBench.rec ? ("en=" + midBench.rec.energy + " hp=" + midBench.rec.hp) : "no rec");

  await uiLeave(g, teamPet);
  const frozen = snap(g, teamPet);
  tickAt(g, localMs(2026, 6, 1, 18, 0));
  const later = snap(g, teamPet);
  check(game.id + " leave freezes vitals while benched", later.rec && frozen.rec && near(later.rec.energy, frozen.rec.energy) && near(later.rec.hp, frozen.rec.hp),
    later.rec && frozen.rec ? ("en " + frozen.rec.energy + " -> " + later.rec.energy) : "missing");

  await uiJoin(g, teamPet);
  const rejoined = snap(g, teamPet);
  check(game.id + " rejoin does not reset vitals", rejoined.rec && frozen.rec && near(rejoined.rec.energy, frozen.rec.energy) && near(rejoined.rec.hp, frozen.rec.hp),
    rejoined.rec ? ("en=" + rejoined.rec.energy + " hp=" + rejoined.rec.hp) : "no rec");
  tickAt(g, localMs(2026, 6, 1, 19, 0));
  const afterHour = snap(g, teamPet);
  check(game.id + " time accounting resumes after rejoin",
    afterHour.rec && rejoined.rec && afterHour.rec.energy < rejoined.rec.energy - 1,
    afterHour.rec && rejoined.rec ? ("en " + rejoined.rec.energy + " -> " + afterHour.rec.energy) : "missing");
}

async function testFeedOnlyTeam(game) {
  const a = 60, b = 61, bench = 62;
  const g = loadGame(game, seedPets(game, [
    { id: a, energy: 40, hp: 40 },
    { id: b, energy: 50, hp: 50 },
    { id: bench, energy: 10, hp: 10 }
  ], [a, b], { food: 30 }));
  const C = g.Care;
  check(game.id + " feed helpers injectable", typeof C.feedOne === "function" && typeof C.feedAll === "function" && typeof C.fillAll === "function");
  const food0 = snap(g, a).food;
  if (typeof C.feedOne === "function") C.feedOne(bench);
  const benchFeed = snap(g, bench);
  check(game.id + " feed one ignores bench", benchFeed.rec && near(benchFeed.rec.energy, 10) && benchFeed.food === food0,
    "en=" + (benchFeed.rec && benchFeed.rec.energy) + " food=" + benchFeed.food);

  if (typeof C.feedOne === "function") C.feedOne(a);
  const one = snap(g, a);
  check(game.id + " feed one charges team member", one.rec && one.rec.energy > 40 && one.food === food0 - 1,
    one.rec ? ("en=" + one.rec.energy + " food=" + one.food) : "no rec");

  if (typeof C.feedAll === "function") C.feedAll();
  const allA = snap(g, a);
  const allB = snap(g, b);
  const allBench = snap(g, bench);
  check(game.id + " feed all skips bench", allBench.rec && near(allBench.rec.energy, 10),
    allBench.rec ? ("bench=" + allBench.rec.energy) : "no rec");
  check(game.id + " feed all feeds remaining team hunger", allB.rec && allB.rec.energy > 50,
    allB.rec ? ("b=" + allB.rec.energy) : "no rec");

  const fillFood = snap(g, a).food;
  let fillRes = null;
  if (typeof C.fillAll === "function") fillRes = C.fillAll();
  const filledA = snap(g, a);
  const filledBench = snap(g, bench);
  check(game.id + " fill feeds team only", filledA.rec && near(filledA.rec.energy, 100, 1) && filledBench.rec && near(filledBench.rec.energy, 10),
    "team=" + (filledA.rec && filledA.rec.energy) + " bench=" + (filledBench.rec && filledBench.rec.energy) + " res=" + JSON.stringify(fillRes) + " foodWas=" + fillFood);
}

async function testPanelShowsTeamOnly(game) {
  const g = loadGame(game, seedPets(game, [
    { id: 70 }, { id: 71 }, { id: 72 }, { id: 73, energy: 55, hp: 66 }
  ], [70, 71, 72]));
  openPanel(g);
  const text = panelText(g);
  const cards = (g.document.getElementById("careModal") || { querySelectorAll() { return []; } }).querySelectorAll(".careCard");
  check(game.id + " 寵物屋 shows at most 3 team cards", cards.length <= 3 && cards.length === 3,
    "cards=" + cards.length + " textHas73=" + (text.indexOf("寵物 73") >= 0));
  check(game.id + " 寵物屋 hides collection pet 73", text.indexOf("寵物 73") < 0, text.slice(0, 200));
  STALE_CTRL.forEach((s) => {
    const btn = findButton(g.document.getElementById("careModal"), (b, t) => t === s);
    const textHit = s === "出隊" ? false : text.indexOf(s) >= 0;
    check(game.id + " panel stale gone: " + s, !btn && !textHit,
      btn ? "panel has button " + s : (textHit ? "panel has " + s : ""));
  });
}

async function testEmpty(game) {
  const g = loadGame(game, { clock: { now: localMs(2026, 6, 1, 10, 0) } });
  check(game.id + " empty team", teamOf(g).length === 0);
  openPanel(g);
  const text = panelText(g);
  check(game.id + " empty 寵物屋 has no auto-join promise", text.indexOf("自動加入") < 0 && text.indexOf("頭 3 隻") < 0, text.slice(0, 180));
  const cards = (g.document.getElementById("careModal") || { querySelectorAll() { return []; } }).querySelectorAll(".careCard");
  check(game.id + " empty 寵物屋 has 0 cards", cards.length === 0, "cards=" + cards.length);
}

function testLegacyFourAliveThreeTeam(game) {
  const pets = [
    { id: 80, energy: 88, hp: 91 },
    { id: 81, energy: 77, hp: 82 },
    { id: 82, energy: 66, hp: 73 },
    { id: 83, energy: 55, hp: 64, badge: "goggles" }
  ];
  const g = loadGame(game, seedPets(game, pets, [80, 81, 82], { lastTick: localMs(2026, 6, 1, 9, 0), careV: 2, now: localMs(2026, 6, 1, 15, 30) }));
  check(game.id + " four alive keep 3 listed teammates", sameTeam(teamOf(g), [80, 81, 82]), "team=" + JSON.stringify(teamOf(g)));
  const extra0 = snap(g, 83);
  check(game.id + " old migrate does not drain inactive fourth", extra0.rec && near(extra0.rec.energy, 55) && near(extra0.rec.hp, 64),
    extra0.rec ? JSON.stringify(extra0.rec) : "no rec");
  tickAt(g, localMs(2026, 6, 1, 18, 0));
  const extra = snap(g, 83);
  const lead = snap(g, 80);
  check(game.id + " fourth alive stays card/collection", extra.mark >= 1 && extra.rec && extra.team.indexOf(83) < 0,
    "mark=" + extra.mark + " team=" + JSON.stringify(extra.team));
  check(game.id + " inactive fourth stays frozen after migrate", extra.rec && extra0.rec && near(extra.rec.energy, extra0.rec.energy) && near(extra.rec.hp, extra0.rec.hp) && extra.rec.badge === "goggles",
    extra.rec ? JSON.stringify(extra.rec) : "no rec");
  check(game.id + " inactive fourth does not drain", extra.rec && near(extra.rec.energy, 55) && near(extra.rec.hp, 64) && extra.rec.badge === "goggles",
    extra.rec ? JSON.stringify(extra.rec) : "no rec");
  check(game.id + " listed teammate still drains", lead.rec && lead.rec.energy < 88, lead.rec ? ("en=" + lead.rec.energy) : "no rec");
  const keys = Object.keys(g.storage.dump());
  check(game.id + " no renamed care key", keys.indexOf(game.careKey) >= 0 && keys.every((k) => k.indexOf("xiaolong") < 0 || game.id === "karson"));
}

function testLegacyTeamOverThree(game) {
  const pets = [90, 91, 92, 93, 91].map((id, i) => ({ id: id === 91 && i === 4 ? 94 : id, energy: 70, hp: 80 }));
  const alive = [
    { id: 90, energy: 70, hp: 80 },
    { id: 91, energy: 71, hp: 81 },
    { id: 92, energy: 72, hp: 82 },
    { id: 93, energy: 73, hp: 83 },
    { id: 94, energy: 74, hp: 84 }
  ];
  const g = loadGame(game, seedPets(game, alive, [90, 91, 91, 400, 92, 93, 94]));
  g.Care.tick();
  const team = teamOf(g);
  check(game.id + " legacy >3 keeps first unique valid listed order", sameTeam(team, [90, 91, 92]),
    "team=" + JSON.stringify(team));
  check(game.id + " extras remain cards", snap(g, 93).mark >= 1 && snap(g, 94).mark >= 1 && team.indexOf(93) < 0 && team.indexOf(94) < 0);
  tickAt(g, localMs(2026, 6, 1, 11, 0));
  check(game.id + " extras do not drain", snap(g, 93).rec && near(snap(g, 93).rec.energy, 73) && snap(g, 94).rec && near(snap(g, 94).rec.energy, 74),
    "93=" + (snap(g, 93).rec && snap(g, 93).rec.energy) + " 94=" + (snap(g, 94).rec && snap(g, 94).rec.energy));
}

async function testLoadPersistence(game) {
  const g = loadGame(game, seedPets(game, [
    { id: 15, energy: 44, hp: 55, badge: "band" },
    { id: 16, energy: 33, hp: 22 }
  ], [15]));
  await uiLeave(g, 15);
  const before = snap(g, 15);
  const g2 = reloadGame(g);
  const after = snap(g2, 15);
  check(game.id + " reload keeps collection membership", after.team.indexOf(15) < 0, "team=" + JSON.stringify(after.team));
  check(game.id + " reload keeps frozen vitals/badge/mark",
    after.rec && before.rec && near(after.rec.energy, before.rec.energy) && near(after.rec.hp, before.rec.hp) && after.rec.badge === "band" && after.mark === before.mark,
    after.rec ? JSON.stringify(after.rec) : "no rec");
}

async function testHero(game) {
  const g = loadGame(game, seedPets(game, [
    { id: 25, energy: 90, hp: 90 },
    { id: 26, energy: 80, hp: 80 },
    { id: 27, energy: 70, hp: 70 }
  ], [25, 26, 27], { food: 40 }));
  check(game.id + " Care.swap exists", typeof g.Care.swap === "function");
  const ok = g.Care.swap(26);
  const team = teamOf(g);
  check(game.id + " hero leaves team", ok === true && team.indexOf(26) < 0, "ok=" + ok + " team=" + JSON.stringify(team) + " hero=" + g.Care.hero());
  check(game.id + " other slots stay", team.indexOf(25) >= 0 && team.indexOf(27) >= 0, "team=" + JSON.stringify(team));
  const rec = snap(g, 26);
  check(game.id + " hero keeps vitals/mark", rec.rec && near(rec.rec.energy, 80) && rec.mark >= 1, rec.rec ? JSON.stringify(rec.rec) : "no rec");
  tickAt(g, localMs(2026, 6, 1, 12, 0));
  const later = snap(g, 26);
  check(game.id + " hero off team does not drain", later.rec && near(later.rec.energy, 80), later.rec ? ("en=" + later.rec.energy) : "no rec");
}

function testSeparateStorage() {
  const shared = makeStorage();
  const k = loadGame(GAMES[0], { storage: shared, clock: { now: localMs(2026, 6, 1, 9, 0) } });
  k.trip.marks[18] = 1;
  k.Care.win(18);
  const a = loadGame(GAMES[1], { storage: shared, clock: { now: localMs(2026, 6, 1, 9, 0) } });
  check("karson win writes karson care key", !!shared.getItem(GAMES[0].careKey));
  check("alpha load does not reuse karson team/pets", !shared.getItem(GAMES[1].careKey) || teamOf(a).indexOf(18) < 0,
    "alphaTeam=" + JSON.stringify(teamOf(a)));
  a.trip.marks[19] = 1;
  a.Care.win(19);
  const k2 = parseJson(shared, GAMES[0].careKey);
  const a2 = parseJson(shared, GAMES[1].careKey);
  check("separate care records", !!k2 && !!a2 && !!petRec(k2, 18) !== false);
  check("alpha win does not put pet on karson team", teamOf(k).indexOf(19) < 0);
}

async function runGame(game) {
  const htmlPath = path.join(ROOT, game.rel);
  check(game.id + " html exists", fs.existsSync(htmlPath), htmlPath);
  if (!fs.existsSync(htmlPath)) return;
  const html = fs.readFileSync(htmlPath, "utf8");
  scanHtml(game, html);
  testUnrelated(game, html);
  await testWinNoAuto(game);
  await testJoinUnderThree(game);
  await testFullTeamSwapFlow(game);
  testSlotEnergy(game);
  await testLeaveKeepsData(game);
  await testBenchFrozenAndRejoin(game);
  await testFeedOnlyTeam(game);
  await testPanelShowsTeamOnly(game);
  await testEmpty(game);
  testLegacyFourAliveThreeTeam(game);
  testLegacyTeamOverThree(game);
  await testLoadPersistence(game);
  await testHero(game);
}

async function main() {
  note("team-only VM; both built games; no browser");
  for (const game of GAMES) {
    try { await runGame(game); }
    catch (e) { fail(game.id + " suite crashed", e && e.stack ? e.stack : String(e)); }
  }
  try { testSeparateStorage(); }
  catch (e) { fail("separate storage crashed", e && e.stack ? e.stack : String(e)); }

  console.log("");
  console.log("fails", fails.length);
  if (fails.length) {
    fails.forEach((f) => console.log(" -", f));
    process.exitCode = 1;
  } else {
    console.log("all passed");
  }
}

main();
