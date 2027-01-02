"use strict";
// node tests/karson-english-flow.cjs [--live] [--out directory]
// A fresh, non-persistent browser context, with no access to sync endpoints.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(__dirname, "..");
const live = process.argv.includes("--live");
const base = live ? "https://danson117-github-io.vercel.app" : "http://127.0.0.1:8080";
const outputIndex = process.argv.indexOf("--out");
const out = outputIndex > -1 ? path.resolve(process.argv[outputIndex + 1]) :
  path.join(os.tmpdir(), "qa-english48-" + (live ? "live" : "local"));
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(file => fs.existsSync(file));
const hub = "/Karson_Learn.html", game = "/word-adventure/index.html", alpha = "/alpha-humanities/index.html";
const assets = new Set([hub, game, alpha, "/alpha-heart/client.js", "/alpha-heart/setup.js",
  "/alpha-heart/karson.js", "/family/hx-shared-sync.js", "/karson-refresh.js", "/karson-release.json",
  "/word-adventure/english-mc.js", "/word-adventure/english-encounter.js",
  "/alpha-humanities/questions.js", "/alpha-humanities/game.js", "/alpha-humanities/cloze.js"]);
const english = "#karsonEnglishMask.show", chinese = "#askMask.show";
const KEY = "karson-p2-english-mc-v1";
const nav = {waitUntil:"domcontentloaded", timeout:45000};
const tablet = {width:1024, height:768};

async function staticOnly(route) {
  const req = route.request(), url = new URL(req.url());
  if (req.method() !== "GET" || url.origin !== base || !assets.has(url.pathname)) return route.abort();
  if (!live) return route.fulfill({path:path.join(root, url.pathname)});
  const response = await route.fetch({maxRedirects:0});
  if (response.status() !== 200) return route.abort();
  return route.fulfill({response});
}
async function ready(p) {
  await p.waitForFunction(() => window.Trip && window.World && World.debug && World.debug().spots?.length);
  if (await p.locator("#mapMask.show").count()) await p.locator("#mapClose").tap();
  await p.waitForTimeout(180);
}
async function reload(p) {
  await p.reload(nav);
  await ready(p);
}
async function shot(p, name) {
  await p.screenshot({path:path.join(out, name + ".jpg"), type:"jpeg", quality:90});
}
async function enter(p) {
  await p.goto(base + hub, nav);
  await p.waitForSelector(".menu-item[data-page].active", {state:"attached"});
  assert.equal(await p.locator('meta[name="app-version"]').getAttribute("content"), "4.8");
  await p.locator("#menu-toggle").tap();
  const link = p.locator('#menu-panel.open a.menu-item[href=".' + game + '?from=karson"]').first();
  await link.tap();
  await p.waitForURL(base + game + "?from=karson", nav);
  await ready(p);
  assert.equal((await p.locator("#relBadge").textContent()).trim(), "4.8");
  const fresh = await p.evaluate(() => ({
    words:WORDS.map(w => w.word), marks:Trip.marks.length, deck:KarsonEnglishMC.ids("all").length,
    english:World.debug().englishSpots, chinese:World.debug().spots
  }));
  assert.equal(fresh.words.length, 399);
  assert.equal(fresh.marks, 399);
  assert.equal(fresh.deck, 43);
  assert.equal(fresh.english.length, 3);
  assert.equal(new Set(fresh.english.map(s => s.id)).size, 3);
  assert.ok(fresh.english.every(s => s.english && /^en:\d+$/.test(s.id) && !s.outcome));
  assert.ok(fresh.chinese.every(s => Number.isInteger(s.id) && s.id >= 0 && s.id < 399 && !s.english));
  await shot(p, "karson-map");
  return fresh.words;
}
async function seed47(p) {
  const pet = await p.evaluate(KEY => {
    const words = WORDS.map(w => w.word), marks = Array(words.length).fill(0);
    const pet = typeof window.petId === "function" ? window.petId(WORDS[0].pet ?? 0) : (WORDS[0].pet ?? 0);
    marks[0] = 2;
    localStorage.setItem("xiaolong-v36", JSON.stringify({mode:"easy", level:0, wave:0, round:1,
      marks, words, team:[pet], batch:[], hold:false, missId:-1, missSlot:-1, missIds:[],
      missSkip:{}, outcomes:{}, freshMiss:[], gap:false, gapSeen:[]}));
    localStorage.setItem("xiaolong-v36-nolegacy", "1");
    localStorage.setItem("xiaolong-v36-care", JSON.stringify({food:12, pets:{
      [pet]:{alive:true, seen:true, energy:80, hp:70, badge:"", gone:"", fleeRoll:null, hp0:null}
    }, bag:[], lastTick:Date.now(), seeded:true, heroId:-1, swaps:0, careV:3, left:[]}));
    localStorage.setItem("v36-rare", JSON.stringify({owned:{166:{id:0, rank:2, word:words[0]}},
      seen:{}, miss:0, starter:1}));
    // In 4.7 remaining=1 would force English on the very next *Chinese* monster.
    localStorage.setItem(KEY, JSON.stringify({remaining:1, queue:["number:40","verb:tidy","number:90"],
      stats:{"verb:tidy":{attempts:2,correct:1}}}));
    sessionStorage.setItem("karson-p2-english-pending-v1", JSON.stringify({
      encounter:0, signature:"easy|0|0|1|0", question:KarsonEnglishMC.make("verb:tidy", Math.random), choice:"skip"
    }));
    return pet;
  }, KEY);
  await reload(p);
  assert.equal(await p.evaluate(() => sessionStorage.getItem("karson-p2-english-pending-v1")), null);
  assert.equal(await p.locator(english + "," + chinese).count(), 0);
  assert.deepEqual(await p.evaluate(() => Trip.team.slice()), [pet]);
  assert.equal(await p.evaluate(() => Trip.marks[0]), 2);
  assert.equal(await p.evaluate(() => Care.info().food), 12);
  assert.ok(await p.evaluate(() => Rare.info().count >= 1));
}
async function tapMonster(p, isEnglish) {
  const spot = await p.evaluate(en => {
    const map = World.debug();
    return (en ? map.englishSpots : map.spots).find(s => !s.outcome);
  }, isEnglish);
  assert.ok(spot, "No available " + (isEnglish ? "English" : "Chinese") + " monster");
  const pt = await p.locator("#map").evaluate((map, s) => {
    const box = map.getBoundingClientRect();
    return {x:box.x + s.x * box.width / map.clientWidth, y:box.y + s.y * box.height / map.clientHeight};
  }, spot);
  await p.touchscreen.tap(pt.x, pt.y);
  await p.locator(english + "," + chinese).first().waitFor({timeout:20000});
  assert.equal(await p.locator(english).count(), isEnglish ? 1 : 0, "Wrong language for " + spot.id);
  assert.equal(await p.locator(chinese).count(), isEnglish ? 0 : 1);
  assert.equal(await p.locator("#askClock").evaluate(el => el.hidden), isEnglish);
  return spot.id;
}
function state(p) {
  return p.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
}
function chineseProgress(p) {
  return p.evaluate(() => ({
    marks:Trip.marks.slice(), team:Trip.team.slice(), batch:Trip.batch.slice(),
    outcomes:Trip.batch.map(id => Trip.outcome(id)), counts:Trip.counts(),
    round:Trip.round, level:Trip.level, wave:Trip.wave, rare:Rare.info(),
    owned:JSON.parse(localStorage.getItem("v36-rare")).owned, care:Care.info()
  }));
}
async function chineseEncounter(p, timeout) {
  const before = await state(p);
  const id = await tapMonster(p, false);
  assert.equal(await p.locator("#askClockNum").textContent(), "7");
  assert.equal(await p.locator("#askWord").textContent(), await p.evaluate(id => WORDS[id].word, id));
  if (timeout) {
    const start = Date.now();
    await p.locator("#missMask.show").waitFor({timeout:10000});
    assert.ok(Date.now() - start >= 5800, "Chinese timeout fired too early");
    assert.equal(await p.evaluate(id => Trip.outcome(id), id), "miss");
  } else {
    await p.locator("#okBtn").tap();
    await p.locator("#winMask.show").waitFor({timeout:5000});
    assert.ok(await p.evaluate(id => Trip.marks[id] > 0, id));
    await p.locator("#goBtn").tap();
    await p.waitForTimeout(300);
  }
  const after = await state(p);
  assert.deepEqual(after.stats, before.stats);
  assert.deepEqual(after.queue, before.queue);
  assert.ok(!after.pending);
  assert.equal(await p.locator(english).count(), 0);
}
async function onlyEnglish(p, q) {
  await p.locator(english).waitFor();
  assert.equal(await p.locator(chinese + ",#winMask.show,#missMask.show").count(), 0);
  assert.equal(await p.locator("#askClock").evaluate(el => el.hidden), true);
  assert.equal(await p.locator(".kem-question").textContent(), q.question);
  assert.equal(q.options.length, 4);
  assert.deepEqual(await p.locator(".kem-choice").allTextContents(), q.options.map((o,i) => "ABCD"[i] + ". " + o));
  assert.doesNotMatch(await p.locator(english).textContent(), /再讀中文|繼續中文挑戰/);
}
async function englishEncounter(p, expected, action, prior) {
  const before = await state(p);
  const id = await tapMonster(p, true);
  const open = await state(p);
  assert.equal(open.pending.encounter, id);
  assert.equal(open.pending.choice, null);
  assert.deepEqual(open.stats, before.stats);
  const q = open.pending.question;
  assert.equal(q.id, expected);
  await onlyEnglish(p, q);
  if (action === "correct") {
    await shot(p, "karson-english-number");
    await p.waitForTimeout(8500);
    await onlyEnglish(p, q);
    assert.deepEqual(await state(p), open);
    await reload(p);
    await onlyEnglish(p, q);
    assert.deepEqual((await state(p)).pending, open.pending);
  } else if (action === "wrong") {
    assert.match(q.question, /____ .+\. \(tidy\)$/);
    await p.setViewportSize({width:390,height:844});
    await shot(p, "karson-english-verb");
  }
  assert.deepEqual(await chineseProgress(p), prior);
  const index = q.options.findIndex(o => (o === q.answer) === (action === "correct"));
  const button = action === "skip" ? p.locator("#karsonEnglishSkip") : p.locator(".kem-choice").nth(index);
  const oldButton = await button.elementHandle();
  await button.tap();
  // Replay the same event on the original control, even if the sheet was redrawn.
  await oldButton.evaluate(b => b.dispatchEvent(new MouseEvent("click", {bubbles:true})));
  await p.locator("#karsonEnglishNext").waitFor();
  await onlyEnglish(p, q);
  assert.match(await p.locator(".kem-result").textContent(), action === "correct" ? /答啱/ : /答案係/);
  assert.equal(await p.locator(".kem-choice:disabled").count(), 4);
  const old = before.stats[expected] || {attempts:0,correct:0};
  const scores = {...before.stats, [expected]:{attempts:old.attempts+1,correct:old.correct+Number(action==="correct")}};
  const answered = await state(p);
  assert.deepEqual(answered.stats, scores);
  assert.equal(answered.pending.choice, action === "skip" ? "skip" : q.options[index]);
  assert.deepEqual(await chineseProgress(p), prior);
  if (action === "correct") {
    await reload(p);
    await p.locator("#karsonEnglishNext").waitFor();
    await onlyEnglish(p, q);
    assert.deepEqual((await state(p)).stats, scores);
    assert.equal(await p.locator(".kem-choice:disabled").count(), 4);
  }
  await p.locator("#karsonEnglishNext").tap();
  await p.waitForTimeout(450);
  assert.equal(await p.locator(english + "," + chinese + ",#winMask.show,#missMask.show").count(), 0);
  assert.equal(await p.locator("#askClock").evaluate(el => el.hidden), true);
  const after = await state(p);
  assert.ok(!after.pending);
  assert.deepEqual(after.stats, scores);
  assert.deepEqual(after.queue, answered.queue);
  assert.deepEqual(await chineseProgress(p), prior);
  const outcome = await p.evaluate(id => World.debug().englishSpots.find(s => s.id === id)?.outcome, id);
  assert.equal(outcome, action === "correct" ? "win" : "miss");
  if (action === "wrong") {
    await p.setViewportSize(tablet);
    await p.waitForTimeout(300);
  }
}
async function checkReturnAndCost(p) {
  const original = await p.evaluate(() => World.debug().englishKey);
  const map = async level => {
    await p.locator("#travelBtn").tap();
    await p.locator('#landGrid button[data-lv="' + level + '"]').tap();
    await p.waitForFunction(l => Trip.level === l && !document.querySelector("#mapMask.show"), level);
    await p.waitForTimeout(350);
    return p.evaluate(() => World.debug());
  };
  const next = await map(1);
  assert.notEqual(next.englishKey, original);
  assert.equal(next.englishSpots.filter(s => !s.outcome).length, 3);
  const back = await map(0);
  assert.equal(back.englishKey, original);
  assert.deepEqual(back.englishSpots.map(s => s.outcome), ["win","miss","miss"]);
  await map(1);
  // Simulate three saved movements, then walk to an English spot via its actual canvas target.
  const readCare = () => p.evaluate(() => {
    const care = JSON.parse(localStorage.getItem("xiaolong-v36-care"));
    return {taps:care.walkTaps, energy:care.pets[Trip.team[0]].energy};
  });
  await p.evaluate(() => { Care.walkMove(); Care.walkMove(); Care.walkMove(); });
  await reload(p);
  const prior = await readCare();
  assert.equal(prior.taps, 3);
  await tapMonster(p, true);
  const reached = await readCare();
  assert.equal(reached.taps, 0);
  assert.ok(Math.abs(prior.energy - reached.energy - 5) < 0.1);
  await p.locator("#karsonEnglishSkip").tap();
  await p.locator("#karsonEnglishNext").tap();
  assert.deepEqual(await readCare(), reached);
}
async function run(browser) {
  const ctx = await browser.newContext({hasTouch:true, isMobile:true, serviceWorkers:"block",
    viewport:tablet, locale:"zh-HK"});
  try {
    await ctx.route("**/*", staticOnly);
    const p = await ctx.newPage(), errors = [];
    p.on("pageerror", error => errors.push(error.message));
    const words = await enter(p);
    await seed47(p);
    assert.deepEqual(await p.evaluate(() => WORDS.map(w => w.word)), words);
    await chineseEncounter(p, false);
    await reload(p);
    const prior = await chineseProgress(p);
    assert.equal(prior.marks[0], 2);
    assert.equal(prior.team.length, 1);
    assert.ok(prior.rare.count);
    await englishEncounter(p, "number:40", "correct", prior);
    await englishEncounter(p, "verb:tidy", "wrong", prior);
    await englishEncounter(p, "number:90", "skip", prior);
    await reload(p);
    assert.equal(await p.locator(english + "," + chinese).count(), 0);
    assert.deepEqual(await p.evaluate(() => World.debug().englishSpots.map(s => s.outcome)), ["win","miss","miss"]);
    assert.deepEqual(await chineseProgress(p), prior);
    const scores = (await state(p)).stats;
    assert.deepEqual(scores, {
      "number:40":{attempts:1,correct:1}, "verb:tidy":{attempts:3,correct:1}, "number:90":{attempts:1,correct:0}
    });
    await chineseEncounter(p, true);
    assert.deepEqual(await p.evaluate(() => WORDS.map(w => w.word)), words);
    await reload(p);
    await checkReturnAndCost(p);
    // A missing optional English script must not freeze the whole map or overwrite English data.
    const englishSnapshot = await state(p);
    await p.route("**/word-adventure/english-mc.js", r => r.abort());
    await reload(p);
    assert.equal(await p.evaluate(() => World.debug().englishSpots.length), 0);
    await chineseEncounter(p, false);
    assert.deepEqual(await state(p), englishSnapshot);
    // Alpha is read-only in this change. Its own entry must not import Karson's English code or save.
    const karsonSnapshot = () => p.evaluate(key => [key,"xiaolong-v36","xiaolong-v36-care","v36-rare"]
      .map(k => localStorage.getItem(k)), KEY);
    const snapshot = await karsonSnapshot();
    await p.goto(base + alpha, nav);
    await ready(p);
    assert.ok(await p.evaluate(() => !window.KarsonEnglishMC && !window.KarsonEnglishEncounter &&
      !document.getElementById("karsonEnglishMask") && !World.debug().englishSpots?.length && WORDS.length === 163));
    assert.deepEqual(await karsonSnapshot(), snapshot);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({pass:true, base, version:"4.8", fromHub:true, retainedWords:399,
      retainedTeam:true, retainedRare:true, regionReturn:true, englishWalkCost:true, missingDeckFallback:true, englishMonsters:3, noChineseFollowUp:true, untimed8500:true,
      reloadPending:true, reloadGraded:true, replayOnce:true, scores, chineseTimer7:true,
      chineseWin:true, chineseTimeout:true, alphaQuestions:163, alphaNoEnglish:true, screenshots:out}));
  } finally {
    await ctx.close();
  }
}
(async () => {
  fs.mkdirSync(out, {recursive:true});
  const browser = await chromium.launch({executablePath:edge, headless:true,
    args:["--disable-sync","--disable-background-networking"]});
  try { await run(browser); } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});
