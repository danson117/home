"use strict";

/**
 * Alpha P5 humanities + science cloze regression (deck 5.28).
 * Isolated headless Edge. Fresh profile. No repo writes. No real player saves.
 *
 *   set PLAYWRIGHT_MODULE=C:\Users\Yanson\Documents\Codex\2026-12-23\skydive\work\node_modules\playwright
 *   node tests/alpha-p5-cloze.cjs --out %TEMP%\alpha520
 *
 * Bank source, in order:
 *   1. alpha-humanities/questions.js when AlphaDeck.id is p5-hum
 *   2. %TEMP%\alpha520\L3.json L4.json L5.json L8.json L9.json
 *   3. built-in mock (2/3 blanks, 12-char answers) so cloze can be checked
 *      before the official questions.js lands
 *
 * After the official bank is in questions.js and index.html is rebuilt:
 *   node tests/alpha-p5-cloze.cjs --require-official --out %TEMP%\alpha520
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const vm = require("vm");
const os = require("os");

const ROOT = path.resolve(__dirname, "..");
const ALPHA_VER = "5.28";
const CARE_KEY = "alpha-hum-v36-care";
const PLAYWRIGHT_CANDIDATES = [process.env.PLAYWRIGHT_MODULE, "playwright"].filter(Boolean);
const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);

const IPAD_LAND = { width: 1024, height: 768 };
const IPAD_PORT = { width: 768, height: 1024 };
const TOPICS = [
  { lesson: 3, topic: "天天好心情", land: 0, file: "L3.json" },
  { lesson: 4, topic: "人際關係", land: 1, file: "L4.json" },
  { lesson: 5, topic: "遇到危機時", land: 2, file: "L5.json" },
  { lesson: 8, topic: "香港的經濟發展", land: 3, file: "L8.json" },
  { lesson: 9, topic: "不同行業的發展", land: 4, file: "L9.json" },
];
const SCIENCE = [
  { lesson: 1, topic: "青春期的轉變", land: 5, idPrefix: "s1-" },
  { lesson: 3, topic: "呼吸系統和消化系統", land: 6, idPrefix: "s3-" },
  { lesson: 4, topic: "微生物放大鏡", land: 7, idPrefix: "s4-" },
  { lesson: 5, topic: "抗生素的應用", land: 8, idPrefix: "s5-" },
  { lesson: 6, topic: "空氣的特性", land: 9, idPrefix: "s6-" },
];
const DECK_LABEL = "小五人文科及科學";
const LONG12 = "一二三四五六七八九十甲乙";
const HIDE_MS = 8200;
const STEP_MS = 8000;
const WALK_MS = 12000;
const JPEG_Q = 62;
const TAP_MIN = 44;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}
function hasFlag(name) {
  return process.argv.indexOf(name) >= 0;
}
function clip(s, n) {
  const t = String(s == null ? "" : s);
  return t.length > n ? t.slice(0, n) : t;
}
function failCheck(results, id, detail) {
  results.checks.push({ id, ok: false, detail: detail == null ? null : detail });
  results.failures.push({ id, detail: detail == null ? null : detail });
}
function passCheck(results, id, detail) {
  results.checks.push({ id, ok: true, detail: detail == null ? null : detail });
}
function loadPlaywright() {
  let last = null;
  for (const mod of PLAYWRIGHT_CANDIDATES) {
    try {
      return require(mod);
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error("playwright not found");
}
function edgePath() {
  for (const p of EDGE_CANDIDATES) {
    if (p && fs.existsSync(p)) return p;
  }
  return "";
}
function mime(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".json")) return "application/json; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}
function loadQuestionsJs(file) {
  const sandbox = { window: {} };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: "questions.js" });
  return {
    deck: sandbox.window.AlphaDeck || {},
    list: Array.isArray(sandbox.window.AlphaQuestions) ? sandbox.window.AlphaQuestions : [],
  };
}
function officialDeck(deck) {
  return !!(deck && deck.trial !== true && String(deck.id || "") === "p5-hum");
}
function officialLabel(deck) {
  return !!(deck && String(deck.label || "") === DECK_LABEL);
}
function humLabel(spec) {
  return "第" + spec.lesson + "課 " + spec.topic;
}
function sciLabel(spec) {
  return "科學第" + spec.lesson + "課 " + spec.topic;
}
function mockQuestion(lesson, topic, n, blanks) {
  const id = "mock-l" + lesson + "-" + String(n).padStart(2, "0");
  if (blanks === 3) {
    return {
      id,
      topic,
      title: "三格最長答案",
      parts: ["這題用來檢查三格同最長答案", "同第二格", "同第三格", "完。"],
      answers: [LONG12, "短答甲", "短答乙"],
    };
  }
  return {
    id,
    topic,
    title: "兩格填充",
    parts: ["這題用來檢查兩格填充", "之後仲有", "完。"],
    answers: ["答案甲", LONG12],
  };
}
function mockBank() {
  const list = [];
  TOPICS.forEach((spec, i) => {
    list.push(mockQuestion(spec.lesson, spec.topic, 1, 2));
    list.push(mockQuestion(spec.lesson, spec.topic, 2, 3));
  });
  return list;
}
function readTempTopic(dir, spec) {
  const file = path.join(dir, spec.file);
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  return Array.isArray(raw) ? raw : null;
}
function resolveBank(workspace, tempDir) {
  const qFile = path.join(workspace, "alpha-humanities", "questions.js");
  const loaded = fs.existsSync(qFile) ? loadQuestionsJs(qFile) : { deck: {}, list: [] };
  if (officialDeck(loaded.deck) && loaded.list.length) {
    return { source: "questions.js", official: true, deck: loaded.deck, list: loaded.list, pending: [] };
  }
  const pending = [];
  const list = [];
  TOPICS.forEach((spec) => {
    const rows = readTempTopic(tempDir, spec);
    if (rows && rows.length) list.push.apply(list, rows);
    else pending.push(spec.file);
  });
  if (list.length) {
    mockBank().forEach((q) => {
      const hasTopic = list.some((row) => row.topic === q.topic);
      const hasTwelve = list.some(
        (row) => row.topic === q.topic && (row.answers || []).some((a) => String(a).length >= 12)
      );
      if (!hasTopic || (!hasTwelve && (q.answers || []).some((a) => String(a).length >= 12))) list.push(q);
    });
    return {
      source: pending.length ? "temp+mock" : "temp-json",
      official: false,
      deck: loaded.deck,
      list,
      pending,
    };
  }
  return { source: "mock", official: false, deck: loaded.deck, list: mockBank(), pending: TOPICS.map((t) => t.file) };
}
function shapeIssues(list) {
  const issues = [];
  const seen = {};
  const counts = {};
  TOPICS.forEach((t) => {
    counts[t.topic] = 0;
  });
  SCIENCE.forEach((t) => {
    counts[t.topic] = 0;
  });
  list.forEach((q, i) => {
    if (!q || typeof q !== "object") {
      issues.push("row " + i + " not object");
      return;
    }
    const id = String(q.id || "");
    const topic = String(q.topic || "");
    const answers = Array.isArray(q.answers) ? q.answers.map(String) : [];
    const parts = Array.isArray(q.parts) ? q.parts.map(String) : [];
    if (!id) issues.push("row " + i + " missing id");
    if (seen[id]) issues.push("duplicate id " + id);
    seen[id] = 1;
    const spec = TOPICS.find((t) => t.topic === topic);
    const sci = SCIENCE.find((t) => t.topic === topic);
    if (spec) {
      counts[topic] += 1;
      if (id.indexOf("mock-") !== 0 && id.indexOf("l" + spec.lesson + "-") !== 0) {
        issues.push(id + " not lesson " + spec.lesson);
      }
    } else if (sci) {
      counts[topic] += 1;
      if (id.indexOf(sci.idPrefix) !== 0) issues.push(id + " not science lesson " + sci.lesson);
    } else issues.push(id + " unknown topic " + topic);
    if (answers.length < 2 || answers.length > 3) issues.push(id + " answers " + answers.length);
    if (parts.length !== answers.length + 1) issues.push(id + " parts " + parts.length);
    answers.forEach((a, ai) => {
      if (!a) issues.push(id + " empty answer " + ai);
      if (a.length > 12) issues.push(id + " answer longer than 12: " + a);
    });
  });
  TOPICS.forEach((t) => {
    if (!counts[t.topic]) issues.push("missing topic " + t.topic);
  });
  return { issues, counts };
}
function scienceShapeIssues(list) {
  const issues = [];
  SCIENCE.forEach((spec) => {
    const rows = (list || []).filter((q) => q && q.topic === spec.topic);
    if (!rows.length) issues.push("missing science topic " + spec.topic);
    rows.forEach((q) => {
      const n = (q.answers || []).length;
      if (n < 2 || n > 3) issues.push(q.id + " science blanks " + n);
    });
  });
  return issues;
}
function pickCases(list) {
  const cases = [];
  TOPICS.forEach((spec) => {
    const rows = list.filter((q) => q && q.topic === spec.topic);
    const two = rows.find((q) => (q.answers || []).length === 2);
    const three = rows.find((q) => (q.answers || []).length === 3);
    if (two) cases.push({ kind: "two", q: two });
    if (three) cases.push({ kind: "three", q: three });
  });
  SCIENCE.forEach((spec) => {
    const rows = list.filter((q) => q && q.topic === spec.topic);
    const two = rows.find((q) => (q.answers || []).length === 2);
    const three = rows.find((q) => (q.answers || []).length === 3);
    if (two) cases.push({ kind: "sci-two", q: two });
    if (three) cases.push({ kind: "sci-three", q: three });
    if (!two && !three && rows[0]) cases.push({ kind: "sci", q: rows[0] });
  });
  let longest = null;
  list.forEach((q) => {
    (q.answers || []).forEach((a) => {
      if (!longest || String(a).length > String(longest.answer).length) longest = { q, answer: a };
    });
  });
  if (longest) cases.push({ kind: "longest", q: longest.q });
  const twelve = list.find((q) => (q.answers || []).some((a) => String(a).length >= 12));
  if (twelve) cases.push({ kind: "twelve", q: twelve });
  const seen = {};
  return cases.filter((c) => {
    const key = c.kind + ":" + c.q.id;
    if (seen[key]) return false;
    seen[key] = 1;
    return true;
  });
}
function fixtureHtml() {
  return `<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Alpha cloze fixture</title>
  <link rel="stylesheet" href="/alpha-humanities/cloze.css">
  <style>
    html, body { margin: 0; height: 100%; background: #071428; }
  </style>
</head>
<body>
  <script src="/alpha-humanities/cloze.js"></script>
  <script>
    window.__clozeResult = null;
    window.openFixture = function (question) {
      window.__clozeResult = null;
      return window.AlphaCloze.open({
        question: question,
        onGrade: function (allCorrect, grades) {
          window.__clozeResult = { allCorrect: !!allCorrect, grades: grades || [] };
        }
      });
    };
  </script>
</body>
</html>`;
}
function startServer(workspace) {
  const fixture = fixtureHtml();
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        if (url.pathname === "/__alpha520/cloze.html") {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
          res.end(fixture);
          return;
        }
        let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
        if (!rel) rel = "index.html";
        const file = path.normalize(path.join(workspace, rel));
        if (!file.startsWith(path.normalize(workspace))) {
          res.writeHead(403);
          res.end("forbidden");
          return;
        }
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
          res.writeHead(404);
          res.end("missing");
          return;
        }
        res.writeHead(200, { "Content-Type": mime(file), "Cache-Control": "no-store" });
        res.end(fs.readFileSync(file));
      } catch (e) {
        res.writeHead(500);
        res.end(clip(e && e.message ? e.message : e, 120));
      }
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
    server.on("error", reject);
  });
}
async function launchProfile(profile, viewport) {
  fs.mkdirSync(profile, { recursive: true });
  const { chromium } = loadPlaywright();
  const exe = edgePath();
  if (!exe) throw new Error("Edge not found");
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: exe,
    viewport,
    screen: viewport,
    userAgent:
      "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: "zh-HK",
    colorScheme: "light",
    headless: true,
    timeout: 20000,
    args: ["--disable-extensions", "--no-first-run", "--disable-sync", "--disable-background-networking"],
  });
  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(STEP_MS);
  page.setDefaultNavigationTimeout(20000);
  return { context, page };
}
async function shot(page, outDir, name, results) {
  const dest = path.join(outDir, name);
  await page.screenshot({ path: dest, type: "jpeg", quality: JPEG_Q, scale: "css" });
  results.shots[name] = dest;
  return dest;
}
async function clozeSnap(page) {
  return page.evaluate(() => {
    const root = document.getElementById("acloze-root");
    const dialog = root && root.querySelector(".acloze-dialog");
    const reveal = root && root.querySelector(".acloze-reveal");
    const blanks = root ? Array.from(root.querySelectorAll(".acloze-blank")) : [];
    const answers = root ? Array.from(root.querySelectorAll(".acloze-answer-text")).map((n) => n.textContent || "") : [];
    const rateAnswers = root
      ? Array.from(root.querySelectorAll(".acloze-rate-answer")).map((n) => (n.textContent || "").trim())
      : [];
    const rows = root
      ? Array.from(root.querySelectorAll(".acloze-rate-row")).map((row) => {
          const buttons = Array.from(row.querySelectorAll(".acloze-rate-btn"));
          return {
            disabled: buttons.length > 0 && buttons.every((b) => b.disabled),
            on: buttons.filter((b) => b.classList.contains("is-on")).map((b) => b.getAttribute("data-grade")),
          };
        })
      : [];
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        right: r.right,
        bottom: r.bottom,
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        scrollH: el.scrollHeight,
        clientH: el.clientHeight,
      };
    };
    const btnBox = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height, text: (el.textContent || "").trim() };
    };
      const rateBtns = root
      ? Array.from(root.querySelectorAll(".acloze-rate-btn")).map((b) => {
          const r = b.getBoundingClientRect();
          return { w: r.width, h: r.height, disabled: !!b.disabled, right: r.right, bottom: r.bottom };
        })
      : [];
    const answerFit = root
      ? Array.from(root.querySelectorAll(".acloze-answer-text, .acloze-rate-answer")).map((n) => ({
          text: n.textContent || "",
          sw: n.scrollWidth,
          cw: n.clientWidth,
        }))
      : [];
    return {
      open: !!root,
      phase: root ? root.getAttribute("data-phase") || "" : "",
      blanks: blanks.length,
      answers,
      rateAnswers,
      rows,
      clock: !!(root && root.querySelector(".acloze-clock")),
      confirm: !!(root && root.querySelector(".acloze-confirm")),
      reveal: reveal ? { text: (reveal.textContent || "").trim(), disabled: !!reveal.disabled, box: btnBox(reveal) } : null,
      dialog: box(dialog),
      body: box(root && root.querySelector(".acloze-body")),
      vw: window.innerWidth,
      vh: window.innerHeight,
      rateBtns,
      answerFit,
      hay: root ? root.innerText : "",
      html: root ? root.innerHTML : "",
      result: window.__clozeResult || null,
    };
  });
}
function leakedAnswers(snap, q) {
  const hits = [];
  const stem = (q.parts || []).join("");
  const hay = String(snap.hay || "");
  (q.answers || []).forEach((ans) => {
    const a = String(ans || "");
    if (!a) return;
    if ((snap.answers || []).indexOf(a) >= 0) hits.push(a);
    if ((snap.rateAnswers || []).indexOf(a) >= 0) hits.push(a);
    if (stem.indexOf(a) >= 0) return;
    if (hay.indexOf(a) >= 0) hits.push(a);
  });
  return hits;
}
function boxClose(a, b, tol) {
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.w - b.w) <= tol && Math.abs(a.h - b.h) <= tol;
}
function layoutIssues(snap) {
  const issues = [];
  const d = snap.dialog;
  if (!d) return ["missing-dialog"];
  if (d.x < -1.5) issues.push("dialog-left");
  if (d.y < -1.5) issues.push("dialog-top");
  if (d.right > snap.vw + 1.5) issues.push("dialog-right");
  if (d.bottom > snap.vh + 1.5) issues.push("dialog-bottom");
  if (d.w < 280) issues.push("dialog-narrow");
  if (snap.reveal && snap.reveal.box && (snap.reveal.box.w < TAP_MIN || snap.reveal.box.h < TAP_MIN)) {
    issues.push("reveal-tap");
  }
  (snap.rateBtns || []).forEach((b, i) => {
    if (b.w + 0.5 < TAP_MIN || b.h + 0.5 < TAP_MIN) issues.push("rate-tap-" + i);
    if (b.bottom > snap.vh + 1.5 || b.right > snap.vw + 1.5) issues.push("rate-offscreen-" + i);
  });
  (snap.answerFit || []).forEach((a, i) => {
    if (a.text && a.sw > a.cw + 2) issues.push("answer-clip-" + i);
  });
  return issues;
}
async function tapSel(page, sel) {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: "visible", timeout: STEP_MS });
  await loc.tap();
}
async function rateBlank(page, index, grade) {
  await tapSel(page, '.acloze-rate-row[data-rate-row="' + index + '"] .acloze-rate-btn[data-grade="' + grade + '"]');
}
async function waitGrade(page) {
  await page.waitForFunction(
    () => document.getElementById("acloze-root") && document.getElementById("acloze-root").getAttribute("data-phase") === "grade",
    null,
    { timeout: STEP_MS }
  );
}
async function openFixture(page, origin, q) {
  await page.goto(origin + "/__alpha520/cloze.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.AlphaCloze && typeof window.openFixture === "function");
  const ok = await page.evaluate((question) => window.openFixture(question), q);
  if (!ok) throw new Error("AlphaCloze.open failed for " + q.id);
  await page.waitForSelector("#acloze-root[data-locked='1']");
  await page.waitForTimeout(40);
}
async function runClozeCase(page, origin, outDir, results, q, viewName, opts) {
  const prefix = viewName + "-" + q.id;
  await page.setViewportSize(viewName === "port" ? IPAD_PORT : IPAD_LAND);
  await openFixture(page, origin, q);
  const opened = await clozeSnap(page);
  await shot(page, outDir, prefix + "-recall.jpg", results);

  if (opened.open && opened.phase === "recall" && opened.blanks === q.answers.length) {
    passCheck(results, prefix + "-open", { blanks: opened.blanks });
  } else failCheck(results, prefix + "-open", opened);

  if (opened.clock) failCheck(results, prefix + "-no-timer", true);
  else passCheck(results, prefix + "-no-timer", true);

  const leak0 = leakedAnswers(opened, q);
  if (leak0.length || opened.answers.length || opened.rateAnswers.some((t) => t)) {
    failCheck(results, prefix + "-hidden", { leak0, answers: opened.answers, rate: opened.rateAnswers });
  } else passCheck(results, prefix + "-hidden", true);

  const inactive = opened.rows.length === q.answers.length && opened.rows.every((r) => r.disabled);
  if (inactive) passCheck(results, prefix + "-grade-wait", opened.rows);
  else failCheck(results, prefix + "-grade-wait", opened.rows);

  await page.evaluate(() => {
    const last = document.querySelector("#acloze-root .acloze-rate-row:last-child");
    if (last && last.scrollIntoView) last.scrollIntoView({ block: "nearest" });
  });
  const recalled = await clozeSnap(page);
  const lay0 = layoutIssues(recalled);
  if (!lay0.length) passCheck(results, prefix + "-layout-recall", recalled.dialog);
  else failCheck(results, prefix + "-layout-recall", { lay0, dialog: recalled.dialog });

  if (opts && opts.waitHide) {
    await page.waitForTimeout(HIDE_MS);
    const still = await clozeSnap(page);
    const leak1 = leakedAnswers(still, q);
    if (still.phase !== "recall" || leak1.length || still.answers.length) {
      failCheck(results, prefix + "-manual-no-timer", { phase: still.phase, leak1 });
    } else passCheck(results, prefix + "-manual-no-timer", { phase: still.phase });
  }

  const before = (await clozeSnap(page)).dialog;
  if (opts && opts.revealByBlank) await tapSel(page, "#acloze-root .acloze-blank");
  else await tapSel(page, "#acloze-root .acloze-reveal");
  await waitGrade(page);
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    const last = document.querySelector("#acloze-root .acloze-rate-row:last-child");
    if (last && last.scrollIntoView) last.scrollIntoView({ block: "nearest" });
  });
  const graded = await clozeSnap(page);
  await shot(page, outDir, prefix + "-grade.jpg", results);

  if (boxClose(before, graded.dialog, 2)) passCheck(results, prefix + "-stable", { before, after: graded.dialog });
  else failCheck(results, prefix + "-stable", { before, after: graded.dialog });

  if (graded.answers.join("\n") === q.answers.join("\n")) passCheck(results, prefix + "-revealed", graded.answers);
  else failCheck(results, prefix + "-revealed", { got: graded.answers, want: q.answers });

  const lay1 = layoutIssues(graded);
  if (!lay1.length) passCheck(results, prefix + "-layout-grade", graded.dialog);
  else failCheck(results, prefix + "-layout-grade", { lay1, dialog: graded.dialog, fit: graded.answerFit });

  if (q.answers.length >= 2) {
    await rateBlank(page, 0, "right");
    const mid = await clozeSnap(page);
    if (mid.open && mid.phase === "grade" && mid.result == null) passCheck(results, prefix + "-independent", mid.rows);
    else failCheck(results, prefix + "-independent", mid);
    await rateBlank(page, 0, "partial");
    const switched = await clozeSnap(page);
    if (switched.rows[0] && switched.rows[0].on.indexOf("partial") >= 0) {
      passCheck(results, prefix + "-regrade-blank", switched.rows[0]);
    } else failCheck(results, prefix + "-regrade-blank", switched.rows[0]);
  }

  if (opts && opts.finish === "win") {
    for (let i = 0; i < q.answers.length; i++) await rateBlank(page, i, "right");
    await page.waitForTimeout(520);
    const done = await page.evaluate(() => window.__clozeResult);
    if (done && done.allCorrect === true) passCheck(results, prefix + "-all-right-win", done);
    else failCheck(results, prefix + "-all-right-win", done);
  } else if (opts && opts.finish === "miss") {
    await rateBlank(page, 0, "wrong");
    for (let i = 1; i < q.answers.length; i++) await rateBlank(page, i, "right");
    await page.waitForTimeout(520);
    const done = await page.evaluate(() => window.__clozeResult);
    if (done && done.allCorrect === false) passCheck(results, prefix + "-not-all-right-miss", done);
    else failCheck(results, prefix + "-not-all-right-miss", done);
  }
}

async function waitReady(page) {
  await page.waitForSelector("#map", { timeout: 12000 });
  await page.waitForFunction(
    () =>
      window.Trip &&
      window.World &&
      typeof window.World.debug === "function" &&
      window.AlphaCloze &&
      window.AlphaHum,
    null,
    { timeout: 12000 }
  );
  await page.waitForFunction(
    () => {
      const d = window.World.debug();
      return d && d.spots && d.spots.length > 0;
    },
    null,
    { timeout: 8000 }
  );
}
async function dumpWorld(page) {
  return page.evaluate(() => window.World.debug());
}
async function tapCanvas(page, spot) {
  const box = await page.locator("#map").boundingBox();
  if (!box) throw new Error("map canvas missing");
  const css = await page.evaluate(() => {
    const map = document.getElementById("map");
    return { w: map.clientWidth || 1, h: map.clientHeight || 1 };
  });
  const x = box.x + spot.x * (box.width / css.w);
  const y = box.y + spot.y * (box.height / css.h);
  await page.touchscreen.tap(x, y);
}
async function closeGameOverlays(page) {
  for (let i = 0; i < 8; i++) {
    const st = await page.evaluate(() => {
      const mask = (id) => {
        const el = document.getElementById(id);
        return !!(el && el.classList && el.classList.contains("show"));
      };
      return {
        cloze: !!document.getElementById("acloze-root"),
        win: mask("winMask"),
        miss: mask("missMask"),
        cele: mask("celeMask"),
      };
    });
    if (st.cloze) break;
    if (st.cele) {
      await tapSel(page, "#celeGo").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    if (st.win) {
      await tapSel(page, "#winClose").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    if (st.miss) {
      await tapSel(page, "#missClose").catch(() => {});
      await page.waitForTimeout(80);
      continue;
    }
    break;
  }
}
async function openLandQuiz(page, land) {
  await closeGameOverlays(page);
  await page.evaluate((lv) => {
    window.Trip.move(lv);
    if (window.World && typeof window.World.refresh === "function") window.World.refresh();
  }, land);
  await page.waitForTimeout(240);
  const st = await dumpWorld(page);
  const open = (st.spots || []).filter((s) => !s.outcome);
  const spot = open[0] || (st.spots || [])[0];
  if (!spot) throw new Error("no monster on land " + land);
  await tapCanvas(page, spot);
  await page.waitForSelector("#acloze-root", { timeout: WALK_MS });
  const q = await page.evaluate(() => {
    const hum = window.AlphaHum;
    let id = null;
    try {
      const raw = sessionStorage.getItem(hum.pendingKey());
      if (raw) id = JSON.parse(raw).id;
    } catch (e) {}
    return hum.questionOf(id);
  });
  return { spot, q, locName: st.locName };
}
function parseHudFood(text) {
  const m = String(text || "").match(/🍎\s*(\d+)/);
  return m ? m[1] | 0 : null;
}
function parseEarnedFood(text) {
  const s = String(text || "");
  const patterns = [
    /食物\s*\+\s*(\d+)/,
    /糧食\s*\+\s*(\d+)/,
    /飼料\s*\+\s*(\d+)/,
    /\+(\d+)\s*(?:份)?(?:食物|糧食|飼料)/,
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = s.match(patterns[i]);
    if (m) return m[1] | 0;
  }
  return null;
}
function rightCount(grades) {
  return (grades || []).filter((g) => g === "right").length;
}
async function readFoodSnap(page) {
  return page.evaluate((careKey) => {
    let saved = 0;
    try {
      const raw = localStorage.getItem(careKey);
      if (raw) saved = JSON.parse(raw).food | 0;
    } catch (e) {}
    let live = saved;
    try {
      if (window.Care && typeof window.Care.info === "function") live = window.Care.info().food | 0;
    } catch (e) {}
    const hudEl = document.getElementById("careBtn");
    const lootEl = document.getElementById("loot");
    const win = document.getElementById("winMask");
    const miss = document.getElementById("missMask");
    const winOn = !!(win && win.classList.contains("show"));
    const missOn = !!(miss && miss.classList.contains("show"));
    const cardHost = document.getElementById("cardHost");
    return {
      saved,
      live,
      hud: hudEl ? String(hudEl.textContent || "") : "",
      loot: lootEl ? String(lootEl.textContent || "") : "",
      lootShown: !!(lootEl && lootEl.offsetParent !== null && String(lootEl.textContent || "").trim()),
      win: winOn,
      miss: missOn,
      winText: winOn ? String(win.innerText || "") : "",
      missText: missOn ? String(miss.innerText || "") : "",
      cardHtml: cardHost ? String(cardHost.innerHTML || "") : "",
      toast: Array.from(document.querySelectorAll(".toast, #toast, .hint"))
        .map((n) => String(n.textContent || ""))
        .join(" "),
    };
  }, CARE_KEY);
}
async function readProgress(page, id) {
  return page.evaluate((qid) => {
    const T = window.Trip || {};
    const W = window.WORDS || [];
    const word = W[qid] || {};
    const pet = word.pet | 0;
    let has = false;
    try {
      has = !!(window.Care && window.Care.has && window.Care.has(pet));
    } catch (e) {}
    return {
      id: qid | 0,
      pet,
      mark: T.marks ? T.marks[qid] | 0 : 0,
      outcome: T.outcome ? String(T.outcome(qid) || "") : "",
      has,
    };
  }, id);
}
async function waitWinOrMiss(page) {
  await page.waitForFunction(
    () => {
      const win = document.getElementById("winMask");
      const miss = document.getElementById("missMask");
      return (win && win.classList.contains("show")) || (miss && miss.classList.contains("show"));
    },
    null,
    { timeout: 4000 }
  );
}
async function findOpenSpotByBlanks(page, blanks, used) {
  for (let land = 0; land < 10; land++) {
    await closeGameOverlays(page);
    await page.evaluate((lv) => {
      window.Trip.move(lv);
      if (window.World && typeof window.World.refresh === "function") window.World.refresh();
    }, land);
    await page.waitForTimeout(240);
    const st = await dumpWorld(page);
    const spots = (st.spots || []).filter((s) => !s.outcome);
    for (let i = 0; i < spots.length; i++) {
      const spot = spots[i];
      if (used && used[spot.id]) continue;
      const q = await page.evaluate((id) => window.AlphaHum.questionOf(id), spot.id);
      if (q && Array.isArray(q.answers) && q.answers.length === blanks) {
        return { land, spot, q, locName: st.locName };
      }
    }
  }
  return null;
}
async function openFoundQuiz(page, found) {
  await closeGameOverlays(page);
  await page.evaluate((lv) => {
    window.Trip.move(lv);
    if (window.World && typeof window.World.refresh === "function") window.World.refresh();
  }, found.land);
  await page.waitForTimeout(240);
  const st = await dumpWorld(page);
  const spot = (st.spots || []).find((s) => s.id === found.spot.id && !s.outcome) || found.spot;
  await tapCanvas(page, spot);
  await page.waitForSelector("#acloze-root", { timeout: WALK_MS });
  const q = await page.evaluate((id) => window.AlphaHum.questionOf(id), found.spot.id);
  return { spot, q: q || found.q, locName: st.locName };
}
function feedbackBlob(snap) {
  if (snap && snap.win) return [snap.loot, snap.winText].join(" \n ");
  if (snap && snap.miss) return [snap.missText, snap.toast].join(" \n ");
  return [snap && snap.loot, snap && snap.winText, snap && snap.missText, snap && snap.toast].join(" \n ");
}
async function runFoodCase(page, origin, outDir, results, spec, used) {
  const found = await findOpenSpotByBlanks(page, spec.blanks, used);
  if (!found) {
    if (spec.optional) {
      results.remaining.push("no open " + spec.blanks + "-blank spot for " + spec.id);
      return null;
    }
    failCheck(results, spec.id + "-spot", { blanks: spec.blanks });
    return null;
  }
  used[found.spot.id] = 1;
  const before = await readFoodSnap(page);
  const beforeProg = await readProgress(page, found.spot.id);
  const opened = await openFoundQuiz(page, found);
  const q = opened.q;
  if (!q || !q.answers || q.answers.length !== spec.blanks) {
    failCheck(results, spec.id + "-open", { q, want: spec.blanks });
    return found;
  }
  if (spec.revealOnly) {
    await tapSel(page, "#acloze-root .acloze-reveal");
    await waitGrade(page);
    const revealed = await readFoodSnap(page);
    if ((revealed.saved | 0) === (before.saved | 0) && (revealed.live | 0) === (before.live | 0)) {
      passCheck(results, spec.id, { before: before.saved, after: revealed.saved, q: q.id });
    } else failCheck(results, spec.id, { before, revealed, q: q.id });
    for (let i = 0; i < spec.grades.length; i++) await rateBlank(page, i, spec.grades[i]);
    await waitWinOrMiss(page);
    await page.waitForTimeout(80);
  } else {
    await tapSel(page, "#acloze-root .acloze-reveal");
    await waitGrade(page);
    const revealed = await readFoodSnap(page);
    if ((revealed.saved | 0) !== (before.saved | 0) || (revealed.live | 0) !== (before.live | 0)) {
      failCheck(results, spec.id + "-reveal-no-grant", { before, revealed });
    } else passCheck(results, spec.id + "-reveal-no-grant", { food: revealed.saved });
    for (let i = 0; i < spec.grades.length; i++) await rateBlank(page, i, spec.grades[i]);
    await waitWinOrMiss(page);
    await page.waitForTimeout(80);
  }

  const after = await readFoodSnap(page);
  const afterProg = await readProgress(page, found.spot.id);
  const want = rightCount(spec.grades);
  const deltaSaved = (after.saved | 0) - (before.saved | 0);
  const deltaLive = (after.live | 0) - (before.live | 0);
  await shot(page, outDir, spec.id + ".jpg", results);

  if (deltaSaved === want && deltaLive === want) {
    passCheck(results, spec.id + "-delta", { want, deltaSaved, deltaLive, before: before.saved, after: after.saved, grades: spec.grades });
  } else {
    failCheck(results, spec.id + "-delta", { want, deltaSaved, deltaLive, before, after, grades: spec.grades, q: q.id });
  }

  const earned = parseEarnedFood(feedbackBlob(after));
  if (want > 0) {
    if (earned === want) passCheck(results, spec.id + "-feedback", { earned, loot: after.loot, miss: after.miss, win: after.win });
    else failCheck(results, spec.id + "-feedback", { earned, want, loot: after.loot, winText: after.winText, missText: after.missText, toast: after.toast });
  } else if (earned == null || earned === 0) {
    passCheck(results, spec.id + "-feedback", { earned, want });
  } else failCheck(results, spec.id + "-feedback", { earned, want, loot: after.loot, missText: after.missText, winText: after.winText });

  const hudFood = parseHudFood(after.hud);
  if (hudFood === (after.saved | 0) && hudFood === (after.live | 0)) {
    passCheck(results, spec.id + "-hud", { hud: after.hud, food: after.saved });
  } else failCheck(results, spec.id + "-hud", { hud: after.hud, hudFood, saved: after.saved, live: after.live });

  const allRight = want === spec.blanks && spec.grades.every((g) => g === "right");
  if (allRight) {
    const starOk = after.win && !after.miss && afterProg.mark === (beforeProg.mark | 0) + 1 && afterProg.has && String(after.cardHtml || "").trim();
    if (starOk) passCheck(results, spec.id + "-card-star", afterProg);
    else failCheck(results, spec.id + "-card-star", { after, afterProg, beforeProg });
  } else {
    const keptUnlock = beforeProg.has ? afterProg.has : !afterProg.has;
    const noPrize = after.miss && !after.win && (afterProg.mark | 0) === (beforeProg.mark | 0) && keptUnlock;
    if (noPrize) passCheck(results, spec.id + "-no-card-star", afterProg);
    else failCheck(results, spec.id + "-no-card-star", { after, afterProg, beforeProg });
  }

  const lockedFood = after.saved | 0;
  await closeGameOverlays(page);
  const locked = await dumpWorld(page);
  const again = (locked.spots || []).find((s) => s.id === found.spot.id);
  if (again) {
    await tapCanvas(page, again);
    await page.waitForTimeout(280);
  }
  const reopen = await page.evaluate(() => !!document.getElementById("acloze-root"));
  const afterRepeat = await readFoodSnap(page);
  if (!reopen && (afterRepeat.saved | 0) === lockedFood) {
    passCheck(results, spec.id + "-repeat-no-extra", { food: afterRepeat.saved, outcome: again && again.outcome });
  } else failCheck(results, spec.id + "-repeat-no-extra", { reopen, afterRepeat, lockedFood, again });

  return { found, q, after, want };
}
async function runFoodDelta(page, origin, outDir, results) {
  const url = origin + "/alpha-humanities/index.html";
  await page.setViewportSize(IPAD_LAND);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitReady(page);
  await page.evaluate((careKey) => {
    try {
      localStorage.removeItem(careKey);
    } catch (e) {}
  }, CARE_KEY);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitReady(page);

  const start = await readFoodSnap(page);
  if ((start.saved | 0) === 0 && (start.live | 0) === 0) passCheck(results, "food-start-zero", start);
  else failCheck(results, "food-start-zero", start);

  const used = {};
  const threePartial = await runFoodCase(page, origin, outDir, results, {
    id: "food-3-two-right",
    blanks: 3,
    grades: ["right", "right", "wrong"],
  }, used);
  await runFoodCase(page, origin, outDir, results, {
    id: "food-3-all-right",
    blanks: 3,
    grades: ["right", "right", "right"],
  }, used);
  await runFoodCase(page, origin, outDir, results, {
    id: "food-3-none-right",
    blanks: 3,
    grades: ["wrong", "wrong", "wrong"],
  }, used);
  await runFoodCase(page, origin, outDir, results, {
    id: "food-3-all-partial",
    blanks: 3,
    grades: ["partial", "partial", "partial"],
  }, used);
  await runFoodCase(page, origin, outDir, results, {
    id: "food-3-partial-plus-right",
    blanks: 3,
    grades: ["partial", "right", "wrong"],
  }, used);
  const two = await runFoodCase(page, origin, outDir, results, {
    id: "food-2-one-right",
    blanks: 2,
    grades: ["right", "wrong"],
  }, used);
  if (two) {
    await runFoodCase(page, origin, outDir, results, {
      id: "food-2-all-right",
      blanks: 2,
      grades: ["right", "right"],
    }, used);
    await runFoodCase(page, origin, outDir, results, {
      id: "food-2-partial-right",
      blanks: 2,
      grades: ["partial", "right"],
      optional: true,
    }, used);
  } else {
    results.remaining.push("official lands had no open 2-blank cloze for food delta");
  }

  const revealFound = await findOpenSpotByBlanks(page, 3, used);
  if (revealFound) {
    await runFoodCase(page, origin, outDir, results, {
      id: "food-reveal-then-grade",
      blanks: 3,
      grades: ["right", "wrong", "wrong"],
      revealOnly: true,
    }, used);
  }

  const beforeReload = await readFoodSnap(page);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitReady(page);
  const afterReload = await readFoodSnap(page);
  const hudReload = parseHudFood(afterReload.hud);
  if ((afterReload.saved | 0) === (beforeReload.saved | 0) && (afterReload.live | 0) === (beforeReload.saved | 0) && hudReload === (beforeReload.saved | 0)) {
    passCheck(results, "food-reload-persist", { before: beforeReload.saved, after: afterReload.saved, hud: afterReload.hud });
  } else failCheck(results, "food-reload-persist", { beforeReload, afterReload, hudReload });

  if (threePartial && threePartial.found) {
    await page.evaluate((lv) => {
      window.Trip.move(lv);
      if (window.World && typeof window.World.refresh === "function") window.World.refresh();
    }, threePartial.found.land);
    await page.waitForTimeout(240);
    const st = await dumpWorld(page);
    const again = (st.spots || []).find((s) => s.id === threePartial.found.spot.id);
    if (again) {
      await tapCanvas(page, again);
      await page.waitForTimeout(280);
    }
    const reopen = await page.evaluate(() => !!document.getElementById("acloze-root"));
    const afterLock = await readFoodSnap(page);
    if (!reopen && (afterLock.saved | 0) === (afterReload.saved | 0)) {
      passCheck(results, "food-reload-repeat-no-extra", { food: afterLock.saved, reopen });
    } else failCheck(results, "food-reload-repeat-no-extra", { reopen, afterLock, afterReload, again });
  }
}
function gameReady(workspace) {
  const html = fs.readFileSync(path.join(workspace, "alpha-humanities", "index.html"), "utf8");
  const loaded = loadQuestionsJs(path.join(workspace, "alpha-humanities", "questions.js"));
  return {
    officialQ: officialDeck(loaded.deck),
    officialHtml: html.indexOf("alpha-hum-v36") >= 0 && html.indexOf("alpha-hum-demo-v36") < 0,
    versionOk: html.indexOf(">" + ALPHA_VER + "</span>") >= 0 && html.indexOf('badge.textContent = "' + ALPHA_VER + '"') >= 0,
    html,
  };
}

async function runIntegration(page, origin, outDir, results) {
  const url = origin + "/alpha-humanities/index.html";
  await page.setViewportSize(IPAD_LAND);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitReady(page);
  await shot(page, outDir, "game-land-map.jpg", results);

  const lands = await page.evaluate(() => {
    const hum = window.AlphaHum;
    return {
      official: !!(hum && hum.officialDeck && hum.officialDeck()),
      topics: hum && hum.landTopics ? hum.landTopics() : [],
      words: (window.WORDS || []).length,
      prefix: hum && hum.keyPrefix ? hum.keyPrefix() : "",
    };
  });
  if (lands.official && lands.words >= 5 && lands.prefix === "alpha-hum-") {
    passCheck(results, "game-official-deck", lands);
  } else failCheck(results, "game-official-deck", lands);

  const labelMiss = [];
  TOPICS.forEach((spec) => {
    if ((lands.topics || [])[spec.land] !== humLabel(spec)) {
      labelMiss.push({ land: spec.land, got: (lands.topics || [])[spec.land], want: humLabel(spec) });
    }
  });
  SCIENCE.forEach((spec) => {
    if ((lands.topics || [])[spec.land] !== sciLabel(spec)) {
      labelMiss.push({ land: spec.land, got: (lands.topics || [])[spec.land], want: sciLabel(spec) });
    }
  });
  if (!labelMiss.length) passCheck(results, "game-land-labels", lands.topics);
  else failCheck(results, "game-land-labels", labelMiss);

  for (let i = 0; i < TOPICS.length; i++) {
    const spec = TOPICS[i];
    const opened = await openLandQuiz(page, spec.land);
    const snap = await clozeSnap(page);
    await shot(page, outDir, "game-land-" + spec.lesson + "-recall.jpg", results);
    const topicOk = opened.q && opened.q.topic === spec.topic;
    const hidden = opened.q && leakedAnswers(snap, opened.q).length === 0 && snap.answers.length === 0;
    if (topicOk && snap.phase === "recall" && hidden && snap.blanks === opened.q.answers.length && !snap.clock) {
      passCheck(results, "game-topic-" + spec.lesson, { id: opened.q.id, blanks: snap.blanks, loc: opened.locName });
    } else {
      failCheck(results, "game-topic-" + spec.lesson, { opened: opened.q, snap: { phase: snap.phase, blanks: snap.blanks, clock: snap.clock }, loc: opened.locName });
    }
    await tapSel(page, "#acloze-root .acloze-reveal");
    await waitGrade(page);
    if (i === 0) {
      for (let b = 0; b < opened.q.answers.length; b++) await rateBlank(page, b, "right");
      await page.waitForTimeout(520);
      const win = await page.waitForFunction(
        () => document.getElementById("winMask") && document.getElementById("winMask").classList.contains("show"),
        null,
        { timeout: 4000 }
      ).then(() => true).catch(() => false);
      await shot(page, outDir, "game-win.jpg", results);
      const winBtn = await page.evaluate(() => {
        const go = document.getElementById("goBtn");
        const close = document.getElementById("winClose");
        const box = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { w: r.width, h: r.height, shown: r.width > 0 && r.height > 0 };
        };
        return { go: box(go), close: box(close) };
      });
      if (win && winBtn.go && winBtn.go.shown && winBtn.close && winBtn.close.shown) {
        passCheck(results, "game-win-buttons", winBtn);
      } else failCheck(results, "game-win-buttons", { win, winBtn });
      await tapSel(page, "#goBtn");
      await page.waitForTimeout(160);
      const winGone = await page.evaluate(() => !(document.getElementById("winMask") && document.getElementById("winMask").classList.contains("show")));
      if (winGone) passCheck(results, "game-win-continue", true);
      else failCheck(results, "game-win-continue", false);
    } else if (i === 1) {
      await rateBlank(page, 0, "partial");
      for (let b = 1; b < opened.q.answers.length; b++) await rateBlank(page, b, "right");
      await page.waitForTimeout(520);
      const miss = await page.waitForFunction(
        () => document.getElementById("missMask") && document.getElementById("missMask").classList.contains("show"),
        null,
        { timeout: 4000 }
      ).then(() => true).catch(() => false);
      await shot(page, outDir, "game-miss.jpg", results);
      const missBtn = await page.evaluate(() => {
        const close = document.getElementById("missClose");
        const r = close ? close.getBoundingClientRect() : null;
        return r ? { w: r.width, h: r.height } : null;
      });
      if (miss && missBtn && missBtn.w >= 32 && missBtn.h >= 32) passCheck(results, "game-miss-buttons", missBtn);
      else failCheck(results, "game-miss-buttons", { miss, missBtn });
      await tapSel(page, "#missClose");
      await page.waitForTimeout(160);
      const locked = await dumpWorld(page);
      const again = (locked.spots || []).find((s) => s.id === opened.spot.id);
      if (again && again.outcome === "miss") {
        await tapCanvas(page, again);
        await page.waitForTimeout(280);
        const reopen = await page.evaluate(() => !!document.getElementById("acloze-root"));
        if (!reopen) passCheck(results, "game-retry-miss-lock", { outcome: again.outcome });
        else failCheck(results, "game-retry-miss-lock", { reopen, again });
      } else failCheck(results, "game-retry-miss-lock", again || locked.spots);
    } else {
      await rateBlank(page, 0, "wrong");
      for (let b = 1; b < opened.q.answers.length; b++) await rateBlank(page, b, "right");
      await page.waitForTimeout(520);
      await closeGameOverlays(page);
    }
  }

  for (let i = 0; i < SCIENCE.length; i++) {
    const spec = SCIENCE[i];
    const opened = await openLandQuiz(page, spec.land);
    const snap = await clozeSnap(page);
    await shot(page, outDir, "game-science-land-" + spec.land + "-recall.jpg", results);
    const topicOk = opened.q && opened.q.topic === spec.topic;
    const blanks = opened.q && opened.q.answers ? opened.q.answers.length : 0;
    const hidden = opened.q && leakedAnswers(snap, opened.q).length === 0 && snap.answers.length === 0;
    if (topicOk && blanks >= 2 && blanks <= 3 && snap.phase === "recall" && hidden && snap.blanks === blanks && !snap.clock) {
      passCheck(results, "game-science-land-" + spec.land, { id: opened.q.id, blanks, loc: opened.locName });
    } else {
      failCheck(results, "game-science-land-" + spec.land, {
        opened: opened.q,
        snap: { phase: snap.phase, blanks: snap.blanks, clock: snap.clock },
        loc: opened.locName,
      });
    }
    await tapSel(page, "#acloze-root .acloze-reveal");
    await waitGrade(page);
    await rateBlank(page, 0, "wrong");
    for (let b = 1; b < blanks; b++) await rateBlank(page, b, "right");
    await page.waitForTimeout(520);
    await closeGameOverlays(page);
  }

  await page.setViewportSize(IPAD_PORT);
  await page.waitForTimeout(280);
  await waitReady(page);
  const portQuiz = await openLandQuiz(page, 0);
  await shot(page, outDir, "game-port-recall.jpg", results);
  const portSnap = await clozeSnap(page);
  const portLay = layoutIssues(portSnap);
  if (!portLay.length) passCheck(results, "game-port-layout", portSnap.dialog);
  else failCheck(results, "game-port-layout", { portLay, dialog: portSnap.dialog, q: portQuiz.q && portQuiz.q.id });
  await tapSel(page, "#acloze-root .acloze-blank");
  await waitGrade(page);
  await shot(page, outDir, "game-port-grade.jpg", results);
}

async function runOldSave(page, origin, results, bank) {
  const first = (bank.list || []).slice(0, 86);
  if (first.length !== 86) {
    failCheck(results, "game-old-save-86", { n: first.length });
    return;
  }
  const titles = first.map((q) => String(q.title || ""));
  await page.goto(origin + "/alpha-humanities/index.html", { waitUntil: "domcontentloaded" });
  await waitReady(page);
  await page.evaluate((payload) => {
    localStorage.setItem("alpha-hum-v36", JSON.stringify(payload.trip));
    localStorage.setItem("alpha-hum-v36-nolegacy", "1");
    localStorage.setItem("alpha-hum-v36-hw", JSON.stringify(payload.hw));
  }, {
    trip: {
      mode: "easy",
      level: 0,
      wave: 0,
      round: 1,
      marks: titles.map((_, i) => (i === 0 ? 1 : i === 85 ? 2 : 0)),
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
    },
    hw: { v: 1, words: { [titles[0]]: 1, [titles[85]]: 2 } },
  });
  await page.goto(origin + "/alpha-humanities/index.html", { waitUntil: "domcontentloaded" });
  await waitReady(page);
  const snap = await page.evaluate(() => {
    const W = window.WORDS || [];
    const T = window.Trip || {};
    return {
      n: W.length,
      q0: W[0] && W[0].qid,
      q85: W[85] && W[85].qid,
      pet0: W[0] && W[0].pet,
      pet85: W[85] && W[85].pet,
      m0: T.marks ? T.marks[0] : null,
      m85: T.marks ? T.marks[85] : null,
      m86: T.marks ? T.marks[86] : null,
      q86: W[86] && W[86].qid,
      prefix: window.AlphaHum && window.AlphaHum.keyPrefix ? window.AlphaHum.keyPrefix() : "",
    };
  });
  const ok =
    snap.n > 86 &&
    snap.q0 === first[0].id &&
    snap.q85 === first[85].id &&
    snap.pet0 === 0 &&
    snap.pet85 === 85 &&
    (snap.m0 | 0) >= 1 &&
    (snap.m85 | 0) >= 2 &&
    (snap.m86 | 0) === 0 &&
    snap.prefix === "alpha-hum-";
  if (ok) passCheck(results, "game-old-save-cards", snap);
  else failCheck(results, "game-old-save-cards", snap);
}

async function main() {
  if (hasFlag("--help") || hasFlag("-h")) {
    console.log(
      [
        "node tests/alpha-p5-cloze.cjs --out <folder>",
        "  --workspace <repo>",
        "  --require-official   fail unless questions.js is p5-hum and game is rebuilt",
      ].join("\n")
    );
    return;
  }

  const workspace = path.resolve(arg("--workspace", ROOT));
  const out = path.resolve(arg("--out", path.join(process.env.TEMP || os.tmpdir(), "alpha520")));
  const tempBanks = path.resolve(arg("--banks", path.join(process.env.TEMP || os.tmpdir(), "alpha520")));
  fs.mkdirSync(out, { recursive: true });

  const results = {
    pass: false,
    workspace,
    out,
    source: "",
    official: false,
    pending: [],
    remaining: [],
    checks: [],
    failures: [],
    shots: {},
    invoke:
      'node tests/alpha-p5-cloze.cjs --workspace "' +
      workspace +
      '" --out "' +
      out +
      '" --require-official',
  };

  if (!edgePath()) {
    results.error = "Edge not found";
    fs.writeFileSync(path.join(out, "alpha-p5-cloze-report.json"), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results));
    process.exit(2);
  }
  loadPlaywright();

  const bank = resolveBank(workspace, tempBanks);
  results.source = bank.source;
  results.official = bank.official;
  results.pending = bank.pending;
  const shape = shapeIssues(bank.list);
  results.counts = shape.counts;
  if (shape.issues.length) failCheck(results, "bank-shape", shape.issues);
  else passCheck(results, "bank-shape", shape.counts);

  if (bank.official) {
    if (officialLabel(bank.deck)) passCheck(results, "bank-deck-label", bank.deck.label);
    else failCheck(results, "bank-deck-label", bank.deck && bank.deck.label);
    const sciIssues = scienceShapeIssues(bank.list);
    if (sciIssues.length) failCheck(results, "bank-science-shape", sciIssues);
    else passCheck(results, "bank-science-shape", true);
    if (bank.list.length > 86) passCheck(results, "bank-appended", { n: bank.list.length });
    else failCheck(results, "bank-appended", { n: bank.list.length });
  }

  const two = bank.list.some((q) => (q.answers || []).length === 2);
  const three = bank.list.some((q) => (q.answers || []).length === 3);
  if (two && three) passCheck(results, "bank-two-and-three", true);
  else failCheck(results, "bank-two-and-three", { two, three });

  const layoutList = bank.list.slice();
  if (!layoutList.some((q) => (q.answers || []).some((a) => String(a).length >= 12))) {
    layoutList.push(mockQuestion(3, TOPICS[0].topic, 1, 2));
  }

  if (!bank.official) {
    results.remaining.push("questions.js is still demo; rerun with --require-official after the official bank is written");
    if (bank.pending.length) results.remaining.push("missing temp banks: " + bank.pending.join(", "));
  }
  const ready = gameReady(workspace);
  if (!ready.officialQ || !ready.versionOk) {
    results.remaining.push("game index is not official " + ALPHA_VER + " yet (rebuild after questions.js)");
  } else if (!ready.officialHtml) {
    results.remaining.push("index.html still uses demo save keys; rebuild after official questions.js");
  }
  if (hasFlag("--require-official")) {
    if (!bank.official) failCheck(results, "require-official-bank", bank.source);
    else passCheck(results, "require-official-bank", bank.source);
    if (!ready.officialQ || !ready.versionOk || !ready.officialHtml) failCheck(results, "require-official-game", ready);
    else passCheck(results, "require-official-game", { officialQ: ready.officialQ, officialHtml: ready.officialHtml, versionOk: ready.versionOk });
  }

  const { server, port } = await startServer(workspace);
  const origin = "http://127.0.0.1:" + port;
  results.origin = origin;
  let ctx = null;
  let foodCtx = null;
  try {
    const launched = await launchProfile(path.join(out, "profile-cloze"), IPAD_LAND);
    ctx = launched.context;
    const page = launched.page;
    const cases = pickCases(layoutList);
    results.cases = cases.map((c) => ({ kind: c.kind, id: c.q.id, topic: c.q.topic, blanks: c.q.answers.length }));

    let first = true;
    for (const view of ["land", "port"]) {
      for (const c of cases) {
        const finish = c.kind === "three" || c.kind === "sci-three" ? "miss" : c.kind === "two" || c.kind === "sci-two" ? "win" : "";
        await runClozeCase(page, origin, out, results, c.q, view, {
          waitHide: first,
          revealByBlank: c.kind === "three" || c.kind === "sci-three",
          finish,
        });
        first = false;
      }
    }

    if (ready.officialQ && ready.versionOk) {
      await runIntegration(page, origin, out, results);
      await runOldSave(page, origin, results, bank);
    } else {
      results.remaining.push("skipped game integration until official questions.js and " + ALPHA_VER + " index.html");
    }
  } catch (e) {
    failCheck(results, "suite-exception", clip(e && e.stack ? e.stack : e, 400));
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }

  try {
    if (ready.officialQ && ready.versionOk) {
      const foodLaunch = await launchProfile(path.join(out, "profile-food"), IPAD_LAND);
      foodCtx = foodLaunch.context;
      await runFoodDelta(foodLaunch.page, origin, out, results);
    } else {
      results.remaining.push("skipped food-delta gameplay until official questions.js and " + ALPHA_VER + " index.html");
    }
  } catch (e) {
    failCheck(results, "food-suite-exception", clip(e && e.stack ? e.stack : e, 400));
  } finally {
    if (foodCtx) await foodCtx.close().catch(() => {});
    server.close();
  }

  results.pass = results.failures.length === 0;
  fs.writeFileSync(path.join(out, "alpha-p5-cloze-report.json"), JSON.stringify(results, null, 2));
  console.log(
    JSON.stringify({
      pass: results.pass,
      source: results.source,
      official: results.official,
      failed: results.failures.map((f) => f.id),
      remaining: results.remaining,
      shots: Object.keys(results.shots),
      out,
      invoke: results.invoke,
    })
  );
  process.exit(results.pass ? 0 : 1);
}

main().catch((e) => {
  console.error(clip(e && e.stack ? e.stack : e, 400));
  process.exit(2);
});
