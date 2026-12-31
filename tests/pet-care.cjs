"use strict";

/**
 * Portable Node VM checks for Care in both adventure games.
 * Fake Date / localStorage / Math.random / crypto.webcrypto.
 * No browser, no real player saves.
 *
 *   node tests/pet-care.cjs
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const nodeCrypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const HOUR = 3600000;
const ENERGY_H = 13 / 0.67;
const HP_H = 13;
const DAY_H = 9;
const NIGHT_H = 22;
const EPS = 0.75;
const ESCAPE_CUM = 0.6;

const GAMES = [
  {
    id: "karson",
    rel: path.join("word-adventure", "index.html"),
    careKey: "xiaolong-v36-care",
    tripKey: "xiaolong-v36"
  },
  {
    id: "alpha",
    rel: path.join("alpha-humanities", "index.html"),
    careKey: "alpha-hum-demo-v36-care",
    tripKey: "alpha-hum-demo-v36"
  }
];

const fails = [];
const notes = [];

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
  notes.push(s);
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

function pickCareScript(html) {
  const hit = extractScripts(html).find((s) => s.indexOf("root.Care = {") >= 0);
  if (!hit) throw new Error("missing Care script");
  return hit;
}

function injectCare(src) {
  const needle = "root.Care = {";
  const i = src.indexOf(needle);
  if (i < 0) throw new Error("missing Care export");
  const extra =
    "feedOne: typeof feedOne==='function'?feedOne:null, " +
    "sendOut: typeof sendOut==='function'?sendOut:null, " +
    "joinTeam: typeof joinTeam==='function'?joinTeam:null, ";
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
    if (!(this instanceof FakeDate)) {
      return new RealDate(nowFn()).toString();
    }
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

function makeRandom(state) {
  return function () {
    if (state.queue.length) return state.queue.shift();
    return state.fallback;
  };
}

function near(a, b, eps) {
  return Math.abs(Number(a) - Number(b)) <= (eps == null ? EPS : eps);
}

function parseCare(storage, key) {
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

function extraNums(rec) {
  const skip = { energy: 1, hp: 1, alive: 1, seen: 1, badge: 1 };
  const out = {};
  if (!rec || typeof rec !== "object") return out;
  Object.keys(rec).forEach((k) => {
    if (skip[k]) return;
    const v = rec[k];
    if (typeof v === "number" && isFinite(v)) out[k] = v;
  });
  return out;
}

function loadGame(game, opts) {
  opts = opts || {};
  const html = fs.readFileSync(path.join(ROOT, game.rel), "utf8");
  const src = injectCare(pickCareScript(html));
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
  math.random = makeRandom(rng);

  const document = {
    readyState: "complete",
    hidden: false,
    body: { appendChild() {}, children: [] },
    documentElement: {},
    head: { appendChild() {} },
    getElementById() { return null; },
    createElement() {
      return {
        style: {},
        children: [],
        setAttribute() {},
        appendChild(c) { this.children.push(c); return c; },
        addEventListener() {},
        querySelector() { return null; }
      };
    },
    addEventListener() {},
    removeEventListener() {}
  };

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
    document,
    addEventListener() {},
    removeEventListener() {},
    Trip: trip
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.global = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: game.id + "-care.js", timeout: 5000 });
  return { sandbox, storage, clock, rng, trip, Care: sandbox.Care, game };
}

function reloadGame(prev, opts) {
  opts = opts || {};
  return loadGame(prev.game, {
    storage: makeStorage(prev.storage.dump()),
    clock: prev.clock,
    rng: opts.rng || prev.rng,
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

function catchWin(g, pet) {
  g.trip.marks[pet] = 1;
  return g.Care.win(pet);
}

function joinActive(g, pet) {
  const C = g.Care || {};
  if (typeof C.join === "function") C.join(pet);
  else if (typeof C.joinTeam === "function") C.joinTeam(pet);
  else if (typeof C.sendOut === "function") C.sendOut(pet);
  return (g.trip.team || []).indexOf(pet) >= 0;
}

function adopt(g, pet) {
  const ret = catchWin(g, pet);
  joinActive(g, pet);
  return ret;
}

function snapshotPet(g, pet) {
  const st = parseCare(g.storage, g.game.careKey);
  const rec = petRec(st, pet);
  return {
    state: st,
    rec,
    has: !!(g.Care && g.Care.has && g.Care.has(pet)),
    team: (g.trip.team || []).slice(),
    mark: g.trip.marks[pet] | 0,
    extras: extraNums(rec)
  };
}

function testAdoptAndDayDrain(game) {
  const pet = 20;
  const g = loadGame(game, { clock: { now: localMs(2026, 6, 1, 9, 0) } });
  check(game.id + " Care.win exists", typeof g.Care.win === "function");
  const ret = catchWin(g, pet);
  const afterWin = snapshotPet(g, pet);
  check(game.id + " Care.win does not auto-join team", afterWin.team.indexOf(pet) < 0 && !(ret && ret.autoAdopt),
    "team=" + JSON.stringify(afterWin.team) + " ret=" + JSON.stringify(ret));
  check(game.id + " Care.win keeps earned mark", afterWin.mark >= 1, "mark=" + afterWin.mark);
  const joined = joinActive(g, pet);
  const snap = snapshotPet(g, pet);
  check(game.id + " deliberate join puts pet on team", joined && snap.team.indexOf(pet) >= 0, JSON.stringify(snap.team));
  check(game.id + " newly joined 100/100", snap.rec && near(snap.rec.energy, 100) && near(snap.rec.hp, 100),
    snap.rec ? ("en=" + snap.rec.energy + " hp=" + snap.rec.hp) : "no rec");

  tickAt(g, localMs(2026, 6, 1, 15, 30));
  const mid = snapshotPet(g, pet);
  const expectEn = 100 - (6.5 * 100 / ENERGY_H);
  check(game.id + " 6.5h daytime consumes 33.5 energy", mid.rec && near(mid.rec.energy, expectEn) && near(mid.rec.hp, 100),
    mid.rec ? ("en=" + mid.rec.energy + " want~" + expectEn.toFixed(2) + " hp=" + mid.rec.hp) : "no rec");

  tickAt(g, localMs(2026, 6, 1, 22, 0));
  const dusk = snapshotPet(g, pet);
  check(game.id + " 13h daytime leaves 33 energy, HP stays 100",
    dusk.has && dusk.rec && near(dusk.rec.energy, 33, 1e-6) && near(dusk.rec.hp, 100),
    dusk.rec ? ("alive=" + dusk.has + " en=" + dusk.rec.energy + " hp=" + dusk.rec.hp) : "no rec");
}

function testNightPause(game) {
  const pet = 21;
  const g = loadGame(game, { clock: { now: localMs(2026, 6, 1, 21, 0) } });
  adopt(g, pet);
  tickAt(g, localMs(2026, 6, 2, 8, 0));
  const morn = snapshotPet(g, pet);
  const expectEn = 100 - (1 * 100 / ENERGY_H);
  check(game.id + " night 22-09 paused; only 21-22 counts",
    morn.has && morn.rec && near(morn.rec.energy, expectEn) && near(morn.rec.hp, 100),
    morn.rec ? ("en=" + morn.rec.energy + " want~" + expectEn.toFixed(2) + " hp=" + morn.rec.hp) : "no rec");

  const g2 = loadGame(game, { clock: { now: localMs(2026, 6, 1, 22, 0) } });
  adopt(g2, pet);
  const before = snapshotPet(g2, pet);
  tickAt(g2, localMs(2026, 6, 2, 9, 0));
  const after = snapshotPet(g2, pet);
  check(game.id + " full night 22:00-09:00 no drain",
    after.rec && before.rec && near(after.rec.energy, before.rec.energy) && near(after.rec.hp, before.rec.hp),
    after.rec ? ("en=" + after.rec.energy + " hp=" + after.rec.hp) : "no rec");
}

function startHungerDay2(game, fallbackRandom) {
  const pet = 22;
  const rng = { queue: [], fallback: fallbackRandom };
  const g = loadGame(game, { clock: { now: localMs(2026, 5, 31, 22, 0) - (ENERGY_H - 13) * HOUR }, rng });
  adopt(g, pet);
  tickAt(g, localMs(2026, 6, 1, 22, 0));
  tickAt(g, localMs(2026, 6, 2, 9, 0));
  return { g, pet };
}

function testEscapeAndDeath(game) {
  const stay = startHungerDay2(game, 0.99);
  tickAt(stay.g, localMs(2026, 6, 2, 12, 0));
  const midStay = snapshotPet(stay.g, stay.pet);
  check(game.id + " high stored random stays through early HP drain",
    midStay.has && midStay.rec && midStay.rec.hp < 100 && midStay.rec.hp > 0,
    midStay.rec ? ("has=" + midStay.has + " hp=" + midStay.rec.hp) : "gone");

  const extrasAtHunger = extraNums(snapshotPet(stay.g, stay.pet).rec);
  tickAt(stay.g, localMs(2026, 6, 2, 16, 0));
  const laterStay = snapshotPet(stay.g, stay.pet);
  check(game.id + " high random still present later on day 2",
    laterStay.has && laterStay.rec && laterStay.rec.hp < 100 && laterStay.rec.hp > 0,
    laterStay.rec ? ("has=" + laterStay.has + " hp=" + laterStay.rec.hp) : "gone");

  const leave = startHungerDay2(game, 0.01);
  tickAt(leave.g, localMs(2026, 6, 2, 12, 0));
  const midLeave = snapshotPet(leave.g, leave.pet);
  tickAt(leave.g, localMs(2026, 6, 2, 18, 0));
  const laterLeave = snapshotPet(leave.g, leave.pet);
  const escapedEarly = !midLeave.has;
  const escapedLater = !laterLeave.has;
  const leaveGone = (laterLeave.rec && laterLeave.rec.gone) || (midLeave.rec && midLeave.rec.gone) || "";
  check(game.id + " low stored random can escape while HP drains",
    (escapedEarly || escapedLater) && leaveGone !== "starved",
    "midHas=" + midLeave.has + " laterHas=" + laterLeave.has + " gone=" + leaveGone);
  check(game.id + " escape chance increases as HP drains",
    laterStay.has && escapedLater,
    "highStay=" + laterStay.has + " earlyGone=" + escapedEarly + " laterGone=" + escapedLater);

  const stored = startHungerDay2(game, 0.99);
  tickAt(stored.g, localMs(2026, 6, 2, 11, 0));
  const beforeReload = snapshotPet(stored.g, stored.pet);
  const extras = extraNums(beforeReload.rec);
  const storedRoll = beforeReload.rec && typeof beforeReload.rec.fleeRoll === "number"
    ? beforeReload.rec.fleeRoll
    : extras.fleeRoll;
  const reRng = { queue: [], fallback: 0.01 };
  const re = reloadGame(stored.g, { rng: reRng });
  tickAt(re, localMs(2026, 6, 2, 16, 0));
  const afterReload = snapshotPet(re, stored.pet);
  check(game.id + " one stored threshold per hunger episode survives reload",
    beforeReload.has && beforeReload.rec && near(beforeReload.rec.energy, 0) &&
      beforeReload.rec.hp < 100 && afterReload.has &&
      (storedRoll == null || near(storedRoll, 0.99, 1e-9) || afterReload.has),
    "beforeHas=" + beforeReload.has + " afterHas=" + afterReload.has +
      " fleeRoll=" + storedRoll + " extras=" + JSON.stringify(extras) +
      " hungerExtras=" + JSON.stringify(extrasAtHunger) +
      (beforeReload.rec ? " en=" + beforeReload.rec.energy + " hp=" + beforeReload.rec.hp : ""));

  const die = startHungerDay2(game, 0.99);
  tickAt(die.g, localMs(2026, 6, 2, 22, 0));
  const dead = snapshotPet(die.g, die.pet);
  check(game.id + " no escape then death after 13h HP",
    !dead.has && (!dead.rec || dead.rec.gone !== "fled"),
    dead.rec ? ("has=" + dead.has + " alive=" + dead.rec.alive + " gone=" + dead.rec.gone + " hp=" + dead.rec.hp) : "no rec");
  check(game.id + " lost pet removed from team",
    !dead.has && dead.team.indexOf(die.pet) < 0,
    "has=" + dead.has + " team=" + JSON.stringify(dead.team));
  check(game.id + " cards/marks preserved after loss",
    !dead.has && dead.mark >= 1,
    "has=" + dead.has + " mark=" + dead.mark);

  const bandHi = startHungerDay2(game, ESCAPE_CUM + 0.05);
  tickAt(bandHi.g, localMs(2026, 6, 2, 22, 0));
  const hiEnd = snapshotPet(bandHi.g, bandHi.pet);
  check(game.id + " random above ~60% does not escape by dusk",
    !hiEnd.has && (!hiEnd.rec || hiEnd.rec.gone !== "fled"),
    "has=" + hiEnd.has + " gone=" + (hiEnd.rec && hiEnd.rec.gone));

  const bandLo = startHungerDay2(game, Math.max(0.01, ESCAPE_CUM - 0.05));
  tickAt(bandLo.g, localMs(2026, 6, 2, 22, 0));
  const loEnd = snapshotPet(bandLo.g, bandLo.pet);
  check(game.id + " random below ~60% leaves by end of HP drain",
    !loEnd.has && (!loEnd.rec || loEnd.rec.gone !== "starved"),
    "has=" + loEnd.has + " gone=" + (loEnd.rec && loEnd.rec.gone));
}

function drainPath(game, mode) {
  const pet = 23;
  const g = loadGame(game, { clock: { now: localMs(2026, 6, 1, 9, 0) } });
  adopt(g, pet);
  const end = localMs(2026, 6, 1, 15, 30);
  if (mode === "offline") {
    tickAt(g, end);
  } else if (mode === "split") {
    let t = localMs(2026, 6, 1, 9, 0);
    while (t < end) {
      t = Math.min(end, t + 30 * 60 * 1000);
      tickAt(g, t);
    }
  } else if (mode === "reload") {
    tickAt(g, localMs(2026, 6, 1, 12, 0));
    const g2 = reloadGame(g);
    tickAt(g2, end);
    return snapshotPet(g2, pet);
  }
  return snapshotPet(g, pet);
}

function testOfflineSplitReload(game) {
  const a = drainPath(game, "offline");
  const b = drainPath(game, "split");
  const c = drainPath(game, "reload");
  check(game.id + " offline vs split ticks match",
    a.rec && b.rec && near(a.rec.energy, b.rec.energy, 0.2) && near(a.rec.hp, b.rec.hp, 0.2),
    a.rec && b.rec ? ("off=" + a.rec.energy + " split=" + b.rec.energy) : "missing");
  check(game.id + " offline vs reload match",
    a.rec && c.rec && near(a.rec.energy, c.rec.energy, 0.2) && near(a.rec.hp, c.rec.hp, 0.2),
    a.rec && c.rec ? ("off=" + a.rec.energy + " reload=" + c.rec.energy) : "missing");
}

function testOldSaveMigrate(game) {
  const pet = 24;
  const oldTick = localMs(2026, 5, 20, 10, 0);
  const now = localMs(2026, 6, 1, 12, 0);
  const seed = {};
  seed[game.careKey] = JSON.stringify({
    food: 4,
    pets: {
      [pet]: { alive: true, seen: true, energy: 80, hp: 90, badge: "" }
    },
    bag: [],
    lastTick: oldTick,
    seeded: true,
    heroId: -1,
    swaps: 0
  });
  const g = loadGame(game, { clock: { now }, seed });
  const snap = snapshotPet(g, pet);
  check(game.id + " old save migrates without retroactive damage",
    snap.has && snap.rec && near(snap.rec.energy, 80) && near(snap.rec.hp, 90),
    snap.rec ? ("has=" + snap.has + " en=" + snap.rec.energy + " hp=" + snap.rec.hp) : "no rec");
  check(game.id + " old save keeps food",
    snap.state && (snap.state.food | 0) === 4,
    snap.state ? ("food=" + snap.state.food) : "no state");
}

async function testParentAuth(sharedStorage) {
  const karson = GAMES[0];
  const alpha = GAMES[1];
  const clock = { now: localMs(2026, 6, 1, 10, 0) };
  const gK = loadGame(karson, { storage: sharedStorage, clock });
  const CareK = gK.Care;

  const hasApi = CareK && typeof CareK.needsParentSetup === "function" && typeof CareK.parentGrant === "function";
  check("karson Care.needsParentSetup/parentGrant exist", hasApi);
  if (!hasApi) {
    check("alpha Care.needsParentSetup/parentGrant exist", false, "skipped; karson API missing");
    return;
  }

  check("first load needs parent setup", !!CareK.needsParentSetup());
  const food0 = CareK.info().food | 0;
  const setup = await CareK.parentGrant(7, "parent-ok1", "parent-ok1");
  const foodAfterSetup = CareK.info().food | 0;
  check("first setup returns object", setup && typeof setup === "object", JSON.stringify(setup));
  check("first setup NO grant", foodAfterSetup === food0, "food " + food0 + " -> " + foodAfterSetup);
  check("first setup clears needsParentSetup", !CareK.needsParentSetup());
  check("first setup flag", !setup || setup.setup === true || setup.ok === true, JSON.stringify(setup));

  const mismatch = await CareK.parentGrant(7, "parent-ok1", "nope");
  check("confirm mismatch rejected", mismatch && mismatch.ok === false, JSON.stringify(mismatch));

  const missing = await CareK.parentGrant(5);
  check("missing password rejected", missing && missing.ok === false, JSON.stringify(missing));
  const wrong = await CareK.parentGrant(5, "wrong-pass", "wrong-pass");
  check("wrong password rejected", wrong && wrong.ok === false, JSON.stringify(wrong));
  check("failed grants do not change food", (CareK.info().food | 0) === foodAfterSetup);

  const badAmt = await CareK.parentGrant(0, "parent-ok1", "parent-ok1");
  const negAmt = await CareK.parentGrant(-2, "parent-ok1", "parent-ok1");
  const nanAmt = await CareK.parentGrant("nope", "parent-ok1", "parent-ok1");
  check("amount 0 invalid", badAmt && badAmt.ok === false, JSON.stringify(badAmt));
  check("amount negative invalid", negAmt && negAmt.ok === false, JSON.stringify(negAmt));
  check("amount non-numeric invalid", nanAmt && nanAmt.ok === false, JSON.stringify(nanAmt));

  const g1 = await CareK.parentGrant(3, "parent-ok1", "parent-ok1");
  const food1 = CareK.info().food | 0;
  check("valid grant adds food", g1 && g1.ok === true && food1 === foodAfterSetup + 3,
    JSON.stringify(g1) + " food=" + food1);
  check("grant return food matches", g1 && (g1.food | 0) === food1, JSON.stringify(g1));

  const g2 = await CareK.parentGrant(4, "parent-ok1");
  const food2 = CareK.info().food | 0;
  check("valid repeated grant", g2 && g2.ok === true && food2 === food1 + 4,
    JSON.stringify(g2) + " food=" + food2);

  const gA = loadGame(alpha, { storage: sharedStorage, clock });
  const CareA = gA.Care;
  const alphaApi = CareA && typeof CareA.needsParentSetup === "function" && typeof CareA.parentGrant === "function";
  check("alpha Care.needsParentSetup/parentGrant exist", alphaApi);
  if (!alphaApi) return;
  check("parent setup shared across both games", !CareA.needsParentSetup());
  const alphaFood0 = CareA.info().food | 0;
  const aGrant = await CareA.parentGrant(6, "parent-ok1");
  const alphaFood1 = CareA.info().food | 0;
  const karsonFoodAfter = CareK.info().food | 0;
  check("alpha valid grant uses shared password", aGrant && aGrant.ok === true && alphaFood1 === alphaFood0 + 6,
    JSON.stringify(aGrant) + " alphaFood=" + alphaFood1);
  check("food stays separate per game", karsonFoodAfter === food2 && alphaFood1 !== karsonFoodAfter,
    "karson=" + karsonFoodAfter + " alpha=" + alphaFood1);

  const aWrong = await CareA.parentGrant(2, "wrong-pass");
  check("alpha wrong password rejected", aWrong && aWrong.ok === false, JSON.stringify(aWrong));
}

function resolveAlphaKeys() {
  const htmlPath = path.join(ROOT, GAMES[1].rel);
  if (!fs.existsSync(htmlPath)) return;
  const html = fs.readFileSync(htmlPath, "utf8");
  if (html.indexOf('var KEY = "alpha-hum-v36"') >= 0 && html.indexOf("alpha-hum-demo-v36") < 0) {
    GAMES[1].careKey = "alpha-hum-v36-care";
    GAMES[1].tripKey = "alpha-hum-v36";
  }
}

async function main() {
  resolveAlphaKeys();
  note("ENERGY_H/HP_H expected (13 / 0.67)/13; daytime local " + DAY_H + ":00-" + NIGHT_H + ":00");
  note("escape model: one stored fleeRoll per hunger episode; ~" + (ESCAPE_CUM * 100) + "% cumulative by full HP drain; gone=fled|starved");

  for (const game of GAMES) {
    const htmlPath = path.join(ROOT, game.rel);
    check(game.id + " html exists", fs.existsSync(htmlPath), htmlPath);
    if (!fs.existsSync(htmlPath)) continue;
    const html = fs.readFileSync(htmlPath, "utf8");
    const eHit = html.match(/var ENERGY_H = ([^;]+)/);
    const hHit = html.match(/var HP_H = ([0-9.]+)/);
    note(game.id + " source ENERGY_H=" + (eHit ? eHit[1] : "?") + " HP_H=" + (hHit ? hHit[1] : "?") +
      " parentGrant=" + (html.indexOf("parentGrant") >= 0));
    try {
      testAdoptAndDayDrain(game);
      testNightPause(game);
      testEscapeAndDeath(game);
      testOfflineSplitReload(game);
      testOldSaveMigrate(game);
    } catch (e) {
      fail(game.id + " suite crashed", e && e.stack ? e.stack : String(e));
    }
  }

  try {
    await testParentAuth(makeStorage());
  } catch (e) {
    fail("parent auth crashed", e && e.stack ? e.stack : String(e));
  }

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
