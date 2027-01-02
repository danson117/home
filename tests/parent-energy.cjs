"use strict";

/**
 * Isolated VM checks for Care.parentDeductEnergy in both adventure games.
 * Fake Date / localStorage / crypto. No browser, no real player saves.
 *
 *   node tests/parent-energy.cjs
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const nodeCrypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const HOUR = 3600000;
const ENERGY_H = 13 / 0.67;
const EPS = 0.75;
const PW = "parent-ok1";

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

function makeCryptoGate() {
  const real = nodeCrypto.webcrypto;
  const gate = { hold: null, onDerive: null };
  function callSubtle(name, args) {
    return real.subtle[name].apply(real.subtle, args);
  }
  gate.crypto = {
    getRandomValues(buf) { return real.getRandomValues(buf); },
    subtle: {
      importKey() { return callSubtle("importKey", arguments); },
      deriveBits() {
        const args = arguments;
        if (typeof gate.onDerive === "function") {
          const notify = gate.onDerive;
          gate.onDerive = null;
          notify();
        }
        const run = function () { return callSubtle("deriveBits", args); };
        if (gate.hold) return Promise.resolve(gate.hold).then(run);
        return run();
      }
    }
  };
  return gate;
}

function withTimeout(promise, ms, label) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label + " timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => { clearTimeout(timer); });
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

function loadGame(game, opts) {
  opts = opts || {};
  const html = fs.readFileSync(path.join(ROOT, game.rel), "utf8");
  const src = pickCareScript(html);
  const storage = opts.storage || makeStorage(opts.seed);
  const clock = opts.clock || { now: localMs(2026, 6, 1, 9, 0) };
  const cryptoGate = opts.cryptoGate || makeCryptoGate();
  const trip = opts.trip || {
    team: [],
    marks: Array(399).fill(0),
    mode: "easy",
    setTeam(arr) { this.team = (arr || []).map((n) => n | 0); }
  };
  const FakeDate = makeDate(() => clock.now);
  const math = Object.create(Math);
  math.random = function () { return 0.99; };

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
    crypto: cryptoGate.crypto,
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
  return { sandbox, storage, clock, trip, Care: sandbox.Care, game, cryptoGate };
}

function reloadGame(prev) {
  return loadGame(prev.game, {
    storage: makeStorage(prev.storage.dump()),
    clock: prev.clock,
    trip: {
      team: (prev.trip.team || []).slice(),
      marks: (prev.trip.marks || []).slice(),
      mode: prev.trip.mode || "easy",
      setTeam(arr) { this.team = (arr || []).map((n) => n | 0); }
    }
  });
}

function snapshotPet(g, pet) {
  const st = parseCare(g.storage, g.game.careKey);
  const rec = petRec(st, pet);
  return {
    state: st,
    rec,
    food: st ? (st.food | 0) : 0,
    has: !!(g.Care && g.Care.has && g.Care.has(pet)),
    team: (g.trip.team || []).slice(),
    mark: g.trip.marks[pet] | 0
  };
}

function adoptJoin(g, pet) {
  g.trip.marks[pet] = 1;
  g.Care.win(pet);
  g.Care.join(pet);
  return (g.trip.team || []).indexOf(pet) >= 0;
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

function htmlHasUi(game) {
  const html = fs.readFileSync(path.join(ROOT, game.rel), "utf8");
  if (game.id === "karson") {
    check("karson html is 4.7", html.indexOf('data-karson-release="4.7"') >= 0 && html.indexOf(">4.7</span>") >= 0);
  } else {
    check("alpha html is 5.28", html.indexOf("?v=5.28") >= 0 && html.indexOf(">5.28</span>") >= 0);
  }
  const ids = [
    "reset37Energy",
    "parentEnergyPanel",
    "parentEnergyQty",
    "parentEnergyPw",
    "parentEnergyGo",
    "parentEnergyBack",
    "parentEnergyStatus",
    "parentEnergyPreview",
    "data-energy-pet",
    "parentDeductEnergy",
    "扣減能量"
  ];
  ids.forEach((id) => {
    check(game.id + " html has " + id, html.indexOf(id) >= 0);
  });
}

async function setupParent(g) {
  const setup = await g.Care.parentGrant(0, PW, PW);
  return setup;
}

async function testGame(game) {
  const clock = { now: localMs(2026, 6, 1, 9, 0) };
  const g = loadGame(game, { clock });
  const Care = g.Care;
  check(game.id + " Care.parentDeductEnergy exists", Care && typeof Care.parentDeductEnergy === "function");
  if (!Care || typeof Care.parentDeductEnergy !== "function") return;

  htmlHasUi(game);

  const team = [0, 7, 20];
  team.forEach((pet) => {
    check(game.id + " join pet " + pet, adoptJoin(g, pet), JSON.stringify(g.trip.team));
  });
  const bench = 25;
  g.trip.marks[bench] = 1;
  Care.win(bench);
  check(game.id + " bench pet stays off team", (g.trip.team || []).indexOf(bench) < 0, JSON.stringify(g.trip.team));

  const beforeSetup = snapshotPet(g, 0);
  const noSetup = await Care.parentDeductEnergy([0, 7, 20], 20, PW);
  const afterNoSetup = snapshotPet(g, 0);
  check(game.id + " no setup rejects deduction", noSetup && noSetup.ok === false, JSON.stringify(noSetup));
  check(game.id + " no setup keeps energy", afterNoSetup.rec && near(afterNoSetup.rec.energy, beforeSetup.rec.energy),
    afterNoSetup.rec ? ("en=" + afterNoSetup.rec.energy) : "no rec");

  const setup = await setupParent(g);
  check(game.id + " parent setup via add food", setup && setup.ok === true && !Care.needsParentSetup(), JSON.stringify(setup));
  const foodBeforeGrant = Care.info().food | 0;
  const grant = await Care.parentGrant(8, PW);
  check(game.id + " original food grant",
    grant && grant.ok === true && (Care.info().food | 0) === foodBeforeGrant + 8,
    JSON.stringify(grant) + " food=" + (Care.info().food | 0) + " before=" + foodBeforeGrant);

  const foodBefore = Care.info().food | 0;
  const marksBefore = team.concat([bench]).map((p) => g.trip.marks[p] | 0);
  const teamBefore = (g.trip.team || []).slice();
  const hpBefore = {};
  team.forEach((p) => { hpBefore[p] = snapshotPet(g, p).rec.hp; });

  const all = await Care.parentDeductEnergy([0, 7, 20], 20, PW);
  check(game.id + " all current 3 deduct 20 once including pet 0", all && all.ok === true, JSON.stringify(all));
  team.forEach((p) => {
    const snap = snapshotPet(g, p);
    check(game.id + " pet " + p + " energy 80 after one deduct 20",
      snap.rec && near(snap.rec.energy, 80),
      snap.rec ? ("en=" + snap.rec.energy) : "no rec");
    check(game.id + " pet " + p + " HP unchanged after deduct",
      snap.rec && near(snap.rec.hp, hpBefore[p]),
      snap.rec ? ("hp=" + snap.rec.hp) : "no rec");
  });
  check(game.id + " food preserved after deduct", (Care.info().food | 0) === foodBefore, "food=" + Care.info().food);
  check(game.id + " team preserved after deduct", JSON.stringify(g.trip.team) === JSON.stringify(teamBefore),
    JSON.stringify(g.trip.team));
  check(game.id + " cards/marks preserved after deduct",
    team.concat([bench]).every((p, i) => (g.trip.marks[p] | 0) === marksBefore[i]),
    JSON.stringify(team.concat([bench]).map((p) => g.trip.marks[p])));
  const benchSnap = snapshotPet(g, bench);
  check(game.id + " bench energy unchanged", benchSnap.rec && near(benchSnap.rec.energy, 100),
    benchSnap.rec ? ("en=" + benchSnap.rec.energy) : "no rec");

  const single = await Care.parentDeductEnergy([7], 10, PW);
  const pet7 = snapshotPet(g, 7);
  const pet0 = snapshotPet(g, 0);
  check(game.id + " single teammate deduct", single && single.ok === true && pet7.rec && near(pet7.rec.energy, 70),
    JSON.stringify(single) + (pet7.rec ? " en=" + pet7.rec.energy : ""));
  check(game.id + " unselected teammate unchanged", pet0.rec && near(pet0.rec.energy, 80),
    pet0.rec ? ("en=" + pet0.rec.energy) : "no rec");

  g.clock.now = localMs(2026, 6, 1, 17, 27);
  Care.tick();
  const drained = snapshotPet(g, 0);
  check(game.id + " 8h27 uses 43.55 of the remaining 80 energy",
    drained.rec && near(drained.rec.energy, 36.45, 1e-6),
    drained.rec ? ("en=" + drained.rec.energy) : "no rec");
  const hpAtCap = drained.rec ? drained.rec.hp : 0;
  const over = await Care.parentDeductEnergy([0], 40, PW);
  const capped = snapshotPet(g, 0);
  check(game.id + " over-current amount clamps to zero",
    over && over.ok === true && capped.rec && near(capped.rec.energy, 0),
    JSON.stringify(over) + (capped.rec ? " en=" + capped.rec.energy : ""));
  check(game.id + " clamp to zero does not drop HP immediately",
    capped.rec && near(capped.rec.hp, hpAtCap),
    capped.rec ? ("hp=" + capped.rec.hp + " want=" + hpAtCap) : "no rec");

  const wrong = await Care.parentDeductEnergy([7], 5, "wrong-pass");
  const afterWrong = snapshotPet(g, 7);
  check(game.id + " wrong password rejected", wrong && wrong.ok === false, JSON.stringify(wrong));
  check(game.id + " wrong password keeps energy", afterWrong.rec && afterWrong.rec.energy > 0,
    afterWrong.rec ? ("en=" + afterWrong.rec.energy) : "no rec");

  const bad0 = await Care.parentDeductEnergy([7], 0, PW);
  const bad101 = await Care.parentDeductEnergy([7], 101, PW);
  const badFrac = await Care.parentDeductEnergy([7], 1.5, PW);
  const badNa = await Care.parentDeductEnergy([7], "nope", PW);
  check(game.id + " amount 0 invalid", bad0 && bad0.ok === false, JSON.stringify(bad0));
  check(game.id + " amount 101 invalid", bad101 && bad101.ok === false, JSON.stringify(bad101));
  check(game.id + " amount fraction invalid", badFrac && badFrac.ok === false, JSON.stringify(badFrac));
  check(game.id + " amount non-numeric invalid", badNa && badNa.ok === false, JSON.stringify(badNa));

  const dup = await Care.parentDeductEnergy([7, 7], 5, PW);
  check(game.id + " duplicate ids rejected", dup && dup.ok === false, JSON.stringify(dup));
  const empty = await Care.parentDeductEnergy([], 5, PW);
  check(game.id + " empty ids rejected", empty && empty.ok === false, JSON.stringify(empty));
  const benchHit = await Care.parentDeductEnergy([bench], 5, PW);
  check(game.id + " bench id rejected", benchHit && benchHit.ok === false, JSON.stringify(benchHit));
  const afterBad = snapshotPet(g, 7);
  const benchAfterBad = snapshotPet(g, bench);
  check(game.id + " invalid requests keep team energy", afterBad.rec && afterBad.rec.energy > 0,
    afterBad.rec ? ("en=" + afterBad.rec.energy) : "no rec");
  check(game.id + " invalid requests keep bench energy", benchAfterBad.rec && near(benchAfterBad.rec.energy, 100),
    benchAfterBad.rec ? ("en=" + benchAfterBad.rec.energy) : "no rec");

  const beforeRace = snapshotPet(g, 7).rec.energy;
  const p1 = Care.parentDeductEnergy([7], 5, PW);
  const p2 = Care.parentDeductEnergy([7], 5, PW);
  const raced = await Promise.all([p1, p2]);
  const afterRace = snapshotPet(g, 7);
  const okCount = raced.filter((r) => r && r.ok).length;
  check(game.id + " repeated simultaneous submission applies once",
    okCount === 1 && afterRace.rec && near(afterRace.rec.energy, beforeRace - 5),
    JSON.stringify(raced) + (afterRace.rec ? " en=" + afterRace.rec.energy + " before=" + beforeRace : ""));

  const persistEn = snapshotPet(g, 7).rec.energy;
  const persistHp = snapshotPet(g, 7).rec.hp;
  const persistFood = Care.info().food | 0;
  const persistTeam = (g.trip.team || []).slice();
  const persistDrain = snapshotPet(g, 20);
  const persistDrainEn = persistDrain.rec ? persistDrain.rec.energy : 0;
  const persistDrainHp = persistDrain.rec ? persistDrain.rec.hp : 0;
  const re = reloadGame(g);
  const reSnap = snapshotPet(re, 7);
  check(game.id + " reload keeps deducted energy", reSnap.rec && near(reSnap.rec.energy, persistEn),
    reSnap.rec ? ("en=" + reSnap.rec.energy + " want=" + persistEn) : "no rec");
  check(game.id + " reload keeps HP/food/team",
    reSnap.rec && near(reSnap.rec.hp, persistHp) && (re.Care.info().food | 0) === persistFood &&
      JSON.stringify(re.trip.team) === JSON.stringify(persistTeam),
    "hp=" + (reSnap.rec && reSnap.rec.hp) + " food=" + re.Care.info().food + " team=" + JSON.stringify(re.trip.team));

  check(game.id + " drain fixture still has daytime energy",
    persistDrain.rec && persistDrainEn > (100 / ENERGY_H) + 0.5,
    persistDrain.rec ? ("en=" + persistDrainEn) : "no rec");
  const later = reloadGame(g);
  later.clock.now = g.clock.now + HOUR;
  later.Care.tick();
  const laterSnap = snapshotPet(later, 20);
  const expectLater = persistDrainEn - (1 * 100 / ENERGY_H);
  check(game.id + " later normal daytime drain after deduct",
    laterSnap.rec && near(laterSnap.rec.energy, expectLater) && near(laterSnap.rec.hp, persistDrainHp),
    laterSnap.rec ? ("en=" + laterSnap.rec.energy + " want~" + expectLater.toFixed(2) + " hp=" + laterSnap.rec.hp) : "no rec");

  const hunger = loadGame(game, { clock: { now: localMs(2026, 6, 1, 9, 0) } });
  await hunger.Care.parentGrant(0, PW, PW);
  adoptJoin(hunger, 0);
  const z = await hunger.Care.parentDeductEnergy([0], 100, PW);
  const zSnap = snapshotPet(hunger, 0);
  check(game.id + " deduct 100 from full clamps to 0 without HP loss",
    z && z.ok === true && zSnap.rec && near(zSnap.rec.energy, 0) && near(zSnap.rec.hp, 100),
    JSON.stringify(z) + (zSnap.rec ? " en=" + zSnap.rec.energy + " hp=" + zSnap.rec.hp : ""));
  hunger.clock.now = localMs(2026, 6, 1, 12, 0);
  hunger.Care.tick();
  const hungered = snapshotPet(hunger, 0);
  check(game.id + " later hunger after zero energy follows existing HP drain",
    hungered.has && hungered.rec && near(hungered.rec.energy, 0) && hungered.rec.hp < 100 && hungered.rec.hp > 0,
    hungered.rec ? ("has=" + hungered.has + " hp=" + hungered.rec.hp) : "gone");

  const roll = loadGame(game, { clock: { now: localMs(2026, 6, 1, 10, 0) } });
  await roll.Care.parentGrant(0, PW, PW);
  adoptJoin(roll, 0);
  const beforeRoll = snapshotPet(roll, 0);
  const origSet = roll.storage.setItem.bind(roll.storage);
  roll.storage.setItem = function (k, v) {
    if (String(k) === game.careKey) throw new Error("forced-save-fail");
    return origSet(k, v);
  };
  const rolled = await roll.Care.parentDeductEnergy([0], 20, PW);
  roll.storage.setItem = origSet;
  const afterRoll = snapshotPet(roll, 0);
  check(game.id + " save failure rolls energy back",
    rolled && rolled.ok === false && afterRoll.rec && near(afterRoll.rec.energy, beforeRoll.rec.energy) &&
      near(afterRoll.rec.hp, beforeRoll.rec.hp),
    JSON.stringify(rolled) + (afterRoll.rec ? " en=" + afterRoll.rec.energy : ""));

  const raceGate = makeCryptoGate();
  const race = loadGame(game, { clock: { now: localMs(2026, 6, 1, 9, 0) }, cryptoGate: raceGate });
  await race.Care.parentGrant(0, PW, PW);
  [0, 7, 20].forEach((pet) => { adoptJoin(race, pet); });
  const raceFood = race.Care.info().food | 0;
  const beforeRaceTeam = {
    0: snapshotPet(race, 0),
    7: snapshotPet(race, 7),
    20: snapshotPet(race, 20)
  };
  check(game.id + " race pet 7 starts on team",
    (race.trip.team || []).indexOf(7) >= 0 && race.Care.isTeam(7),
    JSON.stringify(race.trip.team));
  check(game.id + " race leave API exists", typeof race.Care.leave === "function");

  let releaseHold;
  raceGate.hold = new Promise((resolve) => { releaseHold = resolve; });
  let sawDerive;
  const deriveStarted = new Promise((resolve) => { sawDerive = resolve; });
  raceGate.onDerive = sawDerive;
  const pendingRace = race.Care.parentDeductEnergy([7], 20, PW);
  await withTimeout(deriveStarted, 8000, game.id + " password derive start");
  check(game.id + " password hashing started while pet 7 still team",
    race.Care.isTeam(7) && (race.trip.team || []).indexOf(7) >= 0,
    JSON.stringify(race.trip.team));
  const left = race.Care.leave(7);
  check(game.id + " team change during password hashing removes pet 7",
    left === true && !race.Care.isTeam(7) && (race.trip.team || []).indexOf(7) < 0,
    "left=" + left + " team=" + JSON.stringify(race.trip.team));
  const mid7 = snapshotPet(race, 7);
  check(game.id + " leave during hashing keeps previously eligible energy",
    mid7.rec && near(mid7.rec.energy, beforeRaceTeam[7].rec.energy) && near(mid7.rec.hp, beforeRaceTeam[7].rec.hp),
    mid7.rec ? ("en=" + mid7.rec.energy + " hp=" + mid7.rec.hp) : "no rec");
  releaseHold();
  raceGate.hold = null;
  const racedOff = await withTimeout(pendingRace, 15000, game.id + " password derive finish");
  const afterRace0 = snapshotPet(race, 0);
  const afterRace7 = snapshotPet(race, 7);
  const afterRace20 = snapshotPet(race, 20);
  check(game.id + " team change after submit before write rejects deduction",
    racedOff && racedOff.ok === false,
    JSON.stringify(racedOff));
  check(game.id + " previously eligible pet 7 energy unchanged after team leave",
    afterRace7.rec && near(afterRace7.rec.energy, beforeRaceTeam[7].rec.energy) &&
      near(afterRace7.rec.hp, beforeRaceTeam[7].rec.hp),
    afterRace7.rec ? ("en=" + afterRace7.rec.energy + " hp=" + afterRace7.rec.hp) : "no rec");
  check(game.id + " remaining teammates unchanged after aborted deduct",
    afterRace0.rec && afterRace20.rec &&
      near(afterRace0.rec.energy, beforeRaceTeam[0].rec.energy) &&
      near(afterRace20.rec.energy, beforeRaceTeam[20].rec.energy) &&
      near(afterRace0.rec.hp, beforeRaceTeam[0].rec.hp) &&
      near(afterRace20.rec.hp, beforeRaceTeam[20].rec.hp),
    "p0=" + (afterRace0.rec && afterRace0.rec.energy) + " p20=" + (afterRace20.rec && afterRace20.rec.energy));
  check(game.id + " aborted deduct keeps food and remaining team",
    (race.Care.info().food | 0) === raceFood &&
      JSON.stringify(race.trip.team) === JSON.stringify([0, 20]) &&
      (race.trip.marks[7] | 0) === 1,
    "food=" + race.Care.info().food + " team=" + JSON.stringify(race.trip.team) + " mark7=" + race.trip.marks[7]);
}

async function main() {
  resolveAlphaKeys();
  for (const game of GAMES) {
    const htmlPath = path.join(ROOT, game.rel);
    check(game.id + " html exists", fs.existsSync(htmlPath), htmlPath);
    if (!fs.existsSync(htmlPath)) continue;
    try {
      await testGame(game);
    } catch (e) {
      fail(game.id + " suite crashed", e && e.stack ? e.stack : String(e));
    }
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
