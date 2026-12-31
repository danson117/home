"use strict";

// Run with PLAYWRIGHT_MODULE set as for team-flow.cjs.
// Isolated layout fixtures, not a substitute for the end-to-end win flow.
// node tests/card-visual.cjs --out %TEMP%\card46
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const edge = [process.env.EDGE_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(p => p && fs.existsSync(p));
const root = path.resolve(__dirname, "..");
const arg = process.argv.indexOf("--out");
const out = arg > 0 ? path.resolve(process.argv[arg + 1]) : path.join(os.tmpdir(), "card46");
const sizes = [[1024, 768], [768, 1024], [390, 844], [844, 390]];
const cases = [
  ["karson", "/word-adventure/index.html?from=karson", "v36-rare"],
  ["alpha", "/alpha-humanities/index.html", "alpha-hum-rare"],
];
const report = { frames: [], errors: [] };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const route = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(root, "." + route);
  if (!file.startsWith(root + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", mime[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
});

async function checkGrid(page, label, selector) {
  const problems = await page.locator(selector).evaluateAll(tiles => {
    return tiles.slice(0, 8).filter(el => {
      const r = el.getBoundingClientRect();
      return !r.height || Math.abs(r.width / r.height * 1496 / 1080 - 1) > 0.01 ||
        el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2;
    }).map(el => el.className);
  });
  if (problems.length) report.errors.push([label, selector, ...problems]);
}

async function capture(page, name, kind) {
  const frame = await page.evaluate(async kind => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rare = kind === "back" || kind === "front";
    const card = document.querySelector(rare ? ".rr-on .rr-flip" :
      kind === "album" ? ".pz-on .pz-detail .pz-card" : "#winMask #cardHost .pz-card");
    if (!card) throw Error("Missing " + kind);
    const panel = card.closest(".sheet,.rr-panel,.pz-panel");
    const rect = card.getBoundingClientRect();
    const ratio = rect.width / rect.height;
    const errors = [];
    const check = (pass, error) => { if (!pass) errors.push(error); };
    const contained = (r, outer) => r.left >= outer.left - 1 && r.top >= outer.top - 1 &&
      r.right <= outer.right + 1 && r.bottom <= outer.bottom + 1;
    check(Math.abs(ratio * 1496 / 1080 - 1) <= 0.01, "wrong card ratio");
    check(contained(rect, { left: 0, top: 0, right: innerWidth, bottom: innerHeight }), "outside viewport");
    check(contained(rect, panel.getBoundingClientRect()), "outside panel");
    check(panel.scrollWidth <= panel.clientWidth + 2, "horizontal panel scroll");
    const result = { kind, rect: rect.toJSON(), ratio, panelOverflowY: panel.scrollHeight - panel.clientHeight, errors };
    const inspect = (sel) => {
      const el = card.querySelector(sel);
      check(el && el.getBoundingClientRect().width > 0 && contained(el.getBoundingClientRect(), rect), sel + " missing or clipped");
      if (el) check(el.scrollWidth <= el.clientWidth + 2 && el.scrollHeight <= el.clientHeight + 2, sel + " overflow");
      return el;
    };
    if (rare) {
      const back = card.querySelector(".rr-backface");
      const img = back.querySelector("img");
      check(card.classList.contains("rr-show") === (kind === "front"), "wrong flip state");
      check(!back.textContent.includes("隱藏卡"), "old text back");
      check(Math.abs(back.offsetWidth - card.offsetWidth) <= 1 && Math.abs(back.offsetHeight - card.offsetHeight) <= 1, "back size");
      let src = img?.currentSrc || img?.src || getComputedStyle(back).backgroundImage.match(/url\(["']?([^"')]+)/)?.[1];
      if (src) {
        const picture = img || new Image();
        if (!img) picture.src = src;
        await picture.decode().catch(() => {});
        result.image = [picture.naturalWidth, picture.naturalHeight];
        check(picture.naturalWidth === 1080 && picture.naturalHeight === 1496, "back image not decoded at source dimensions");
      } else errors.push("missing back image");
      if (kind === "front") {
        [".rr-face", ".rr-name", ".rr-word", ".rr-illust"].forEach(inspect);
        check(/草.*毒.*HP45/.test(inspect(".pz-vitals").textContent.replace(/\s/g, "")), "rare species");
        check(inspect(".pz-stats").textContent.replace(/\s/g, "") === "攻擊49防禦49速度45", "rare stats");
      }
      const turn = panel.querySelector("[data-rr-turn]");
      check(turn && turn.getBoundingClientRect().bottom <= innerHeight + 1, "turn control below viewport");
    } else {
      const info = Dex.info(Number(card.dataset.pzPet));
      const vitals = inspect(".pz-vitals");
      const text = vitals ? [vitals.innerText, ...[vitals, ...vitals.querySelectorAll("*")].map(el =>
        [el.getAttribute("alt"), el.getAttribute("title"), el.getAttribute("aria-label")].join(" "))].join(" ") : "";
      result.expected = { hp: info.hp, types: info.types };
      result.vitals = text.trim();
      check(info.hp > 0 && /HP/i.test(text) && text.includes(String(info.hp)), "HP");
      check(info.types.length && info.types.every(t => text.includes(t)), "types");
      [".pz-name", ".pz-word", ".pz-illust"].forEach(inspect);
      check(inspect(".pz-stats").textContent.replace(/\s/g, "") ===
        "攻擊" + info.attack + "防禦" + info.defense + "速度" + info.speed, "profile stats");
      if (vitals) {
        const box = vitals.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        check(box.height > 0 && card.contains(hit) && getComputedStyle(vitals).visibility === "visible", "obscured vitals");
      }
    }
    return result;
  }, kind);
  report.frames.push({ name, ...frame });
  if (frame.errors.length) report.errors.push([name, ...frame.errors]);
  await page.screenshot({ path: path.join(out, name + ".jpg"), type: "jpeg", quality: 85 });
}

async function run(browser, origin, [game, url, key]) {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, reducedMotion: "reduce",
    serviceWorkers: "block", locale: "zh-HK", viewport: { width: 1024, height: 768 } });
  try {
    await ctx.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    await ctx.addInitScript(key => {
      localStorage.setItem(key, JSON.stringify({ owned: { 166: { id: 1, rank: 2 }, 206: { id: 0, rank: 1 } }, seen: {}, starter: 1 }));
    }, key);
    const page = await ctx.newPage();
    page.setDefaultTimeout(4000);
    page.on("pageerror", e => report.errors.push([game, String(e)]));
    await page.goto(origin + url, { timeout: 20000 });
    await page.waitForFunction(() => window.Prize && window.Dex && window.Rare && window.Trip);
    const ids = await page.evaluate(() => {
      const rare = Array.from({ length: 42 }, (_, i) => Dex.cardDetails(null, i + 166));
      if (rare.filter(r => r.header && r.stats).length !== 34 || rare[40].header || rare[40].stats) throw Error("rare coverage");
      for (let i = 0; i < WORDS.length; i++) {
        if (!Prize.card(i, 1).includes("pz-vitals")) throw Error("Missing species " + i);
      }
      const ids = [null, null];
      const tmp = document.createElement("div");
      for (let i = 0; i < Math.min(WORDS.length, 151) && ids.includes(null); i++) {
        tmp.innerHTML = Prize.card(i, 1);
        const count = Dex.info(Number(tmp.firstElementChild.dataset.pzPet)).types.length;
        if (count === 1 && ids[0] == null) ids[0] = i;
        if (count === 2 && ids[1] == null) ids[1] = i;
      }
      if (ids[0] == null || ids[1] == null) throw Error("No representative IDs");
      Trip.marks[ids[1]] = 2;
      return ids;
    });
    for (const [width, height] of sizes) {
      const label = game + "-" + width + "x" + height + "-";
      await page.setViewportSize({ width, height });
      for (let index = 0; index < ids.length; index++) {
        await page.evaluate(({ id, rank }) => {
          document.querySelectorAll(".mask.show").forEach(el => el.classList.remove("show"));
          const el = id => document.getElementById(id);
          el("cardHost").innerHTML = Prize.card(id, rank);
          el("loot").textContent = "飼料 +1";
          el("winUndoBtn").classList.add("show");
          el("inviteBtn").classList.add("show");
          el("rareFindBtn").classList.toggle("show", rank === 2);
          el("winMask").classList.add("show");
          el("winMask").querySelector(".sheet").scrollTop = 0;
        }, { id: ids[index], rank: index + 1 });
        await capture(page, label + (index ? "dual" : "single"), "win");
      }
      await page.evaluate(() => {
        document.getElementById("winMask").classList.remove("show");
        Prize.album();
      });
      await checkGrid(page, label, ".pz-grid .pz-tile");
      await page.locator('[data-pz-tile="' + ids[1] + '"]').tap({ position: { x: 12, y: 12 } });
      await capture(page, label + "album", "album");
      await page.locator(".pz-detail [data-pz-close]").tap();
      await page.evaluate(() => { Rare.open(); });
      await checkGrid(page, label, ".rr-grid .rr-tile");
      await page.locator('[data-rr-card="206"]').tap();
      if (await page.locator(".rr-face .pz-vitals,.rr-face .pz-stats").count()) throw Error("Non-species stats");
      await page.locator("[data-rr-back]").tap();
      await page.locator('[data-rr-card="166"]').tap();
      await capture(page, label + "front", "front");
      await page.locator("[data-rr-turn]").tap();
      await page.waitForTimeout(100);
      await capture(page, label + "back", "back");
      await page.locator(".rr-backface img").tap();
      await page.waitForSelector(".rr-flip.rr-show", { state: "attached" });
      await page.locator(".rr-detail [data-rr-close]").tap();
    }
  } finally { await ctx.close(); }
}

(async () => {
  if (!edge) throw Error("Set EDGE_PATH");
  fs.mkdirSync(out, { recursive: true });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: edge, headless: true, args: ["--disable-background-networking", "--disable-sync"] });
    for (const game of cases) {
      try { await run(browser, "http://127.0.0.1:" + server.address().port, game); }
      catch (e) { report.errors.push([game[0], e.stack]); }
    }
  } finally {
    if (browser) await browser.close();
    server.close();
    report.pass = report.errors.length === 0 && report.frames.length === cases.length * sizes.length * 5;
    fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ pass: report.pass, out, frames: report.frames.length, errors: report.errors }));
    if (!report.pass) process.exitCode = 1;
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
