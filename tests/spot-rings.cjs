"use strict";

/**
 * Map challenge-monster rings for Karson word-adventure and Alpha humanities.
 * No Playwright, no TEMP paths.
 *
 *   node tests/spot-rings.cjs
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const KARSON_VER = "4.6";
const ALPHA_VER = "5.26";
const ALPHA_HUB_VER = "5.27";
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

function namedFn(html, name) {
  const startMark = "  function " + name + "(";
  const start = html.indexOf(startMark);
  if (start < 0) throw new Error("missing " + name);
  if (html.indexOf(startMark, start + startMark.length) >= 0) throw new Error("duplicate " + name);
  let i = html.indexOf("{", start);
  let depth = 0;
  for (; i < html.length; i++) {
    if (html[i] === "{") depth += 1;
    else if (html[i] === "}") {
      depth -= 1;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  throw new Error("unterminated " + name);
}

function mockRing(fnSrc, kind, size) {
  const calls = [];
  const ctx = {
    save() { calls.push(["save"]); },
    restore() { calls.push(["restore"]); },
    beginPath() { calls.push(["beginPath"]); },
    arc(x, y, r) { calls.push(["arc", x, y, r]); },
    stroke() { calls.push(["stroke", this.strokeStyle, this.lineWidth, (this._dash || []).slice()]); },
    setLineDash(d) { this._dash = d || []; calls.push(["dash", this._dash.slice()]); },
    lineCap: "",
    lineJoin: "",
    strokeStyle: "",
    lineWidth: 0,
  };
  vm.runInNewContext(fnSrc + "\ndrawSpotRing(ctx, 40, 80, size, kind);", {
    ctx, kind, size, Math, Number,
  });
  return { ctx, calls };
}

function checkGame(rel, label) {
  const file = path.join(ROOT, rel);
  const html = fs.readFileSync(file, "utf8");
  const spots = namedFn(html, "drawSpots");
  const statue = namedFn(html, "drawStatue");
  const ring = namedFn(html, "drawSpotRing");
  const hero = namedFn(html, "drawHero");
  const team = namedFn(html, "drawFollowers");

  check(label + " drawSpotRing once", html.split("  function drawSpotRing(").length === 2);
  check(label + " spots call ring", spots.indexOf("drawSpotRing(") >= 0);
  check(label + " no gold tick on spots", spots.indexOf("drawGoldTick(") < 0);
  check(label + " no lock/win seal on statue", statue.indexOf("drawLockSeal(") < 0 && statue.indexOf("drawWinSeal(") < 0);
  check(label + " hero has no ring", hero.indexOf("drawSpotRing(") < 0);
  check(label + " followers have no ring", team.indexOf("drawSpotRing(") < 0);
  check(label + " lock helper kept", html.indexOf("function isLockedSpotId(id)") >= 0);
  check(label + " save helpers kept", spots.indexOf("spotOutcome(id)") >= 0 && spots.indexOf("isDone(id)") >= 0);
  check(label + " pet 33 size kept", spots.indexOf("pet === 33 ? size * 1.26 : size") >= 0);
  check(label + " paintPal centered", html.indexOf("ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);") >= 0);
  check(label + " ring on body", ring.indexOf("size * 0.5 + 3") >= 0 && ring.indexOf("ctx.arc(x, y, r") >= 0);

  const open = mockRing(ring, "", 80);
  const win = mockRing(ring, "win", 80);
  const miss = mockRing(ring, "miss", 80);
  const tall = mockRing(ring, "", 80 * 1.26);
  const arcs = (pack) => pack.calls.filter((c) => c[0] === "arc");
  const strokes = (pack) => pack.calls.filter((c) => c[0] === "stroke");

  check(label + " two arcs", arcs(open).length === 2 && arcs(win).length === 2 && arcs(miss).length === 2);
  check(label + " ring centered on body y", arcs(open)[0][1] === 40 && arcs(open)[0][2] === 80);
  check(label + " open radius", Math.abs(arcs(open)[0][3] - 43) < 1e-9);
  check(label + " tall #33 radius", Math.abs(arcs(tall)[0][3] - (80 * 1.26 * 0.5 + 3)) < 1e-9);
  check(label + " round caps", open.ctx.lineCap === "round");
  check(label + " dark halo", String(strokes(open)[0][1]).indexOf("16,28,40") >= 0);
  check(label + " open dashed white", strokes(open)[1][1] === "#FFFFFF" && strokes(open)[1][3].length > 0);
  check(label + " win solid green", strokes(win)[1][1] === "#22E85A" && strokes(win)[1][3].length === 0);
  check(label + " miss solid red", strokes(miss)[1][1] === "#F02828" && strokes(miss)[1][3].length === 0);
}

function main() {
  checkGame(path.join("word-adventure", "index.html"), "karson");
  checkGame(path.join("alpha-humanities", "index.html"), "alpha");

  const karsonHub = fs.readFileSync(path.join(ROOT, "Karson_Learn.html"), "utf8");
  const alphaHub = fs.readFileSync(path.join(ROOT, "Alpha_Learn.html"), "utf8");
  const karsonGame = fs.readFileSync(path.join(ROOT, "word-adventure", "index.html"), "utf8");
  const alphaGame = fs.readFileSync(path.join(ROOT, "alpha-humanities", "index.html"), "utf8");
  const release = fs.readFileSync(path.join(ROOT, "karson-release.json"), "utf8");

  check("karson hub " + KARSON_VER, karsonHub.indexOf("Ver." + KARSON_VER) >= 0 && karsonHub.indexOf('content="' + KARSON_VER + '"') >= 0);
  check("karson stable URL", karsonHub.indexOf('href="./word-adventure/index.html?from=karson"') >= 0);
  check("karson game " + KARSON_VER, karsonGame.indexOf('data-karson-release="' + KARSON_VER + '"') >= 0 && karsonGame.indexOf(">" + KARSON_VER + "</span>") >= 0);
  check("karson release json", release.indexOf('{"version":"' + KARSON_VER + '"}') >= 0);
  check("alpha hub " + ALPHA_HUB_VER, alphaHub.indexOf("Ver." + ALPHA_HUB_VER) >= 0 && alphaHub.indexOf('content="' + ALPHA_HUB_VER + '"') >= 0);
  check("alpha stable URL", alphaHub.indexOf('href="./alpha-humanities/index.html"') >= 0);
  check("alpha game " + ALPHA_VER, alphaGame.indexOf(">" + ALPHA_VER + "</span>") >= 0 && alphaGame.indexOf('badge.textContent = "' + ALPHA_VER + '"') >= 0);
  check("karson join/leave wording", (karsonGame.indexOf(">加入隊伍<") >= 0 || karsonGame.indexOf('"加入隊伍"') >= 0) && (karsonGame.indexOf(">退出隊伍<") >= 0 || karsonGame.indexOf('"退出隊伍"') >= 0) && karsonGame.indexOf("邀請同行") < 0);
  check("alpha join/leave wording", (alphaGame.indexOf(">加入隊伍<") >= 0 || alphaGame.indexOf('"加入隊伍"') >= 0) && (alphaGame.indexOf(">退出隊伍<") >= 0 || alphaGame.indexOf('"退出隊伍"') >= 0) && alphaGame.indexOf("邀請同行") < 0);

  if (fails.length) {
    console.error("RESULT FAIL", fails.length);
    fails.forEach((f) => console.error(" -", f));
    process.exit(1);
  }
  console.log("RESULT PASS");
}

main();
