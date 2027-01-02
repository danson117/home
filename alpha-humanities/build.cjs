"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "word-adventure", "index.html");
const HERE = __dirname;
const VERSION = "5.28";
const KARSON_RELEASE = "4.8";
const TITLE = "Pokémon 大冒險";
const DECK_LABEL = "小五人文科及科學";
const CACHE = "?v=" + VERSION;
const HUM_TOPICS = ["天天好心情", "人際關係", "遇到危機時", "香港的經濟發展", "不同行業的發展"];
const HUM_LESSONS = [3, 4, 5, 8, 9];
const HUM_LANDS = ["森林", "沙灘", "花海", "秋林", "雪地"];
const SCI_TOPICS = ["青春期的轉變", "呼吸系統和消化系統", "微生物放大鏡", "抗生素的應用", "空氣的特性"];
const SCI_LESSONS = [1, 3, 4, 5, 6];
const SCI_LANDS = [5, 6, 7, 8, 9];
const OFFICIAL_TOPICS = HUM_TOPICS.concat(SCI_TOPICS);
const OFFICIAL_LESSONS = HUM_LESSONS.concat(SCI_LESSONS);
const OFFICIAL_LANDS = HUM_LANDS.concat(["暮色", "水晶洞", "星空", "竹林", "珊瑚灣"]);
const LEGACY_N = 86;
const LEGACY_CORE_HASH = "91b2472889d7cdf5fa177831b3a10610615f433cae505b498ce78b26c46a79c3";
const LEGACY_IDS = ["l3-01","l3-02","l3-03","l3-04","l3-05","l3-06","l3-07","l3-08","l3-09","l3-10","l3-11","l3-12","l3-13","l3-14","l3-15","l3-16","l4-01","l4-02","l4-03","l4-04","l4-05","l4-06","l4-07","l4-08","l4-09","l4-10","l4-11","l4-12","l4-13","l4-14","l4-15","l4-16","l4-17","l4-18","l5-01","l5-02","l5-03","l5-04","l5-05","l5-06","l5-07","l5-08","l5-10","l5-11","l5-12","l5-13","l5-14","l5-15","l5-16","l5-17","l5-18","l8-01","l8-02","l8-03","l8-04","l8-05","l8-06","l8-07","l8-08","l8-09","l8-10","l8-11","l8-12","l8-13","l8-14","l8-15","l8-16","l8-17","l8-18","l9-01","l9-02","l9-03","l9-04","l9-05","l9-06","l9-07","l9-08","l9-09","l9-10","l9-11","l9-12","l9-13","l9-14","l9-15","l9-16","l9-17"];
const LEGACY_TITLES = ["情緒與態度","問題持續","壓力來源","面對情緒","欺凌應對","情緒持續","欺凌行為","欺凌種類","相處底線","測驗與吵架","減壓方法","被威脅","叫人別玩","四種來源","舒緩方法","現場處理","減少紛爭","朋友相處","面對朋友","相處技巧","認識自己","良好關係","朋友應有表現","看待自己","維持關係","不當要求","多角度看自己","三種做法","誰的做法正確","兩個情境","與父母相處","與父母爭執","發揮與改善","待人態度","交往須知","網上交友","陌生邀約","自我防衛","行為界定","當事感受","應對步驟","身體接觸","網友邀約","單獨見面","網上支援機構","情緒出路","逆境支援","可求助對象","面對挫折","人生態度","離開現場後","發展條件","交通角色","運輸建設","理財原則","享用公共服務","五項因素","政府收支","依法編訂收支","使用服務","吸引投資","往來便利","法律制度","優惠措施","財政原則","圖書館借書","無人納稅","政府主要收入","公共開支項目","主要工業","工業的變化","主要行業","政府支援","新興行業","資源投放","消費轉變","本地行業","七十年代","國家政策","政府推動","工業年代","行業年代","職位需求","企業招聘","科研支援","預留撥款"];

function officialLessonLabel(index) {
  index = index | 0;
  if (index < 0 || index >= OFFICIAL_LESSONS.length) fail("lesson label index");
  if (index < HUM_TOPICS.length) return "第" + HUM_LESSONS[index] + "課 " + HUM_TOPICS[index];
  return "科學第" + SCI_LESSONS[index - HUM_TOPICS.length] + "課 " + SCI_TOPICS[index - HUM_TOPICS.length];
}

function officialIdPrefix(index) {
  index = index | 0;
  if (index < 0 || index >= OFFICIAL_LESSONS.length) fail("lesson id prefix");
  if (index < HUM_TOPICS.length) return "l" + HUM_LESSONS[index] + "-";
  return "s" + SCI_LESSONS[index - HUM_TOPICS.length] + "-";
}

function coreRecord(q) {
  return {
    id: q && q.id,
    topic: q && q.topic,
    title: q && q.title,
    parts: q && q.parts,
    answers: q && q.answers
  };
}

function maskedStem(parts) {
  return parts.map(function (part) { return String(part); }).join("\u0001");
}

function fail(msg) {
  throw new Error("alpha-humanities build: " + msg);
}

function mustHave(html, needle, label) {
  if (html.indexOf(needle) < 0) fail("missing " + (label || needle));
}

function replaceOnce(html, from, to, label) {
  const i = html.indexOf(from);
  if (i < 0) fail("missing " + (label || from.slice(0, 80)));
  if (html.indexOf(from, i + from.length) >= 0) fail("duplicate " + (label || from.slice(0, 80)));
  return html.slice(0, i) + to + html.slice(i + from.length);
}

function replaceFirst(html, from, to, label) {
  const i = html.indexOf(from);
  if (i < 0) fail("missing " + (label || from.slice(0, 80)));
  return html.slice(0, i) + to + html.slice(i + from.length);
}

function replaceAll(html, from, to, label, minCount) {
  if (!from) fail("empty replace " + label);
  let n = 0;
  let out = "";
  let i = 0;
  while (true) {
    const at = html.indexOf(from, i);
    if (at < 0) break;
    out += html.slice(i, at) + to;
    i = at + from.length;
    n += 1;
  }
  out += html.slice(i);
  if (n < (minCount || 1)) fail("missing " + (label || from) + " count=" + n);
  return out;
}

function replaceIfPresent(html, from, to, label) {
  if (html.indexOf(from) < 0) return html;
  return replaceOnce(html, from, to, label);
}

function replaceAllIfPresent(html, from, to, label) {
  if (!from || html.indexOf(from) < 0) return html;
  return replaceAll(html, from, to, label, 1);
}

function replaceHugeLine(html, prefix, replacement, label) {
  const start = html.indexOf(prefix);
  if (start < 0) fail("missing huge line " + (label || prefix));
  const end = html.indexOf("\n", start);
  if (end < 0) fail("unterminated huge line " + (label || prefix));
  if (html.indexOf(prefix, start + prefix.length) >= 0) fail("duplicate huge line " + (label || prefix));
  return html.slice(0, start) + replacement + html.slice(end);
}

function replaceKarsonRefresh(html) {
  const re = new RegExp(
    "  <script defer src=\"\\.\\./karson-refresh\\.js\" data-karson-page=\"game\" data-karson-release=\"" +
      KARSON_RELEASE.replace(".", "\\.") +
      "\"><\\/script>\\n"
  );
  if (!re.test(html)) fail("missing karson-refresh " + KARSON_RELEASE);
  return html.replace(re, "");
}

function replaceRelBadge(html) {
  const re = new RegExp("<span id=\"relBadge\" aria-hidden=\"true\">" + KARSON_RELEASE.replace(".", "\\.") + "<\\/span>");
  if (!re.test(html)) fail("missing relBadge " + KARSON_RELEASE);
  return html.replace(re, "<span id=\"relBadge\" aria-hidden=\"true\">" + VERSION + "</span>");
}

function replaceNamedFunction(html, name, replacement, label) {
  const startMark = "  function " + name + "(";
  const start = html.indexOf(startMark);
  if (start < 0) fail("missing function " + (label || name));
  if (html.indexOf(startMark, start + startMark.length) >= 0) fail("duplicate function " + (label || name));
  let i = html.indexOf("{", start);
  if (i < 0) fail("unterminated function " + (label || name));
  let depth = 0;
  for (; i < html.length; i++) {
    const ch = html[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return html.slice(0, start) + replacement + html.slice(i + 1);
      }
    }
  }
  fail("unterminated function " + (label || name));
}

function replaceOnceOrFn(html, from, to, fnName, fnReplacement, label) {
  if (html.indexOf(from) >= 0) return replaceOnce(html, from, to, label);
  if (html.indexOf("function eligibleLand(level, step)") >= 0 && html.indexOf(to.slice(0, 40)) >= 0) return html;
  return replaceNamedFunction(html, fnName, fnReplacement, label);
}

function loadQuestions(file) {
  file = file || path.join(HERE, "questions.js");
  if (!fs.existsSync(file)) fail("questions.js missing");
  const sandbox = { window: {}, console: console };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(fs.readFileSync(file, "utf8"), sandbox, { filename: "questions.js" });
  const list = sandbox.window.AlphaQuestions;
  const deck = sandbox.window.AlphaDeck || {};
  if (!Array.isArray(list) || !list.length) fail("AlphaQuestions empty");
  list.forEach(function (q, i) {
    if (!q || !q.id || !q.topic || !q.title) fail("question " + i + " missing id/topic/title");
    if (!Array.isArray(q.parts) || !Array.isArray(q.answers)) fail("question " + i + " bad parts/answers");
    if (q.answers.length < 1 || q.parts.length !== q.answers.length + 1) fail("question " + i + " blank count");
    q.parts.forEach(function (part, pi) {
      if (typeof part !== "string") fail("question " + i + " part " + pi + " not string");
    });
    q.answers.forEach(function (ans, ai) {
      if (typeof ans !== "string") fail("question " + i + " answer " + ai + " not string");
    });
  });
  const trial = !!deck.trial;
  if (!trial) assertOfficialDeck(list, deck);
  return { list: list, deck: deck, trial: trial, file: file };
}

function assertOfficialDeck(list, deck) {
  const counts = {};
  const seenId = {};
  const seenStem = {};
  const seenTitle = {};
  let i, q, topic, id, lesson, n, expect, stem, ai, pi, ans, part, title;
  if (String(deck.id || "") !== "p5-hum") fail("official deck id");
  if (deck.trial) fail("official deck still trial");
  if (String(deck.label || "") !== DECK_LABEL) fail("official deck label");
  if (list.length <= LEGACY_N) fail("official deck missing appended science questions");
  if (LEGACY_IDS.length !== LEGACY_N || LEGACY_TITLES.length !== LEGACY_N) fail("legacy freeze length");
  OFFICIAL_TOPICS.forEach(function (name) { counts[name] = 0; });
  const crypto = require("crypto");
  const legacyCore = [];
  for (i = 0; i < list.length; i++) {
    q = list[i];
    topic = String(q.topic);
    id = String(q.id);
    if (OFFICIAL_TOPICS.indexOf(topic) < 0) fail("unknown official topic " + topic);
    if (seenId[id]) fail("duplicate id " + id);
    seenId[id] = 1;
    title = String(q.title == null ? "" : q.title).trim();
    if (!title) fail("blank title " + id);
    if (seenTitle[title]) fail("duplicate title \"" + title + "\" " + seenTitle[title] + " / " + id);
    seenTitle[title] = id;
    lesson = OFFICIAL_LESSONS[OFFICIAL_TOPICS.indexOf(topic)];
    expect = officialIdPrefix(OFFICIAL_TOPICS.indexOf(topic));
    if (id.indexOf(expect) !== 0) fail("id " + id + " not in lesson " + lesson);
    if (i < LEGACY_N) {
      if (HUM_TOPICS.indexOf(topic) < 0) fail("legacy slot " + i + " not humanities");
      if (id !== LEGACY_IDS[i]) fail("legacy id " + i + " " + id);
      if (title !== LEGACY_TITLES[i]) fail("legacy title " + i + " " + title);
      legacyCore.push(coreRecord(q));
    } else if (SCI_TOPICS.indexOf(topic) < 0) {
      fail("appended question " + id + " not science");
    }
    if (!Array.isArray(q.answers) || q.answers.length < 2 || q.answers.length > 3) {
      fail("official " + id + " needs 2-3 answers");
    }
    if (!Array.isArray(q.parts) || q.parts.length !== q.answers.length + 1) {
      fail("official " + id + " parts mismatch");
    }
    for (ai = 0; ai < q.answers.length; ai++) {
      ans = q.answers[ai];
      if (typeof ans !== "string" || !String(ans).trim()) fail("official " + id + " empty answer " + ai);
    }
    for (pi = 0; pi < q.parts.length; pi++) {
      part = q.parts[pi];
      if (typeof part !== "string") fail("official " + id + " part " + pi + " not string");
    }
    stem = maskedStem(q.parts);
    if (seenStem[stem]) fail("duplicate masked stem " + seenStem[stem] + " / " + id);
    seenStem[stem] = id;
    counts[topic] += 1;
  }
  if (crypto.createHash("sha256").update(JSON.stringify(legacyCore)).digest("hex") !== LEGACY_CORE_HASH) {
    fail("legacy 86 records changed");
  }
  n = 0;
  for (i = LEGACY_N; i < list.length; i++) {
    topic = String(list[i].topic);
    while (n < SCI_TOPICS.length && topic !== SCI_TOPICS[n]) n += 1;
    if (n >= SCI_TOPICS.length) fail("science topics out of order at " + list[i].id);
  }
  for (i = 0; i < OFFICIAL_TOPICS.length; i++) {
    n = counts[OFFICIAL_TOPICS[i]] | 0;
    if (n < 1) fail("missing topic " + OFFICIAL_TOPICS[i]);
  }
}

function keysFor(trial) {
  const p = trial ? "alpha-hum-demo-" : "alpha-hum-";
  return {
    prefix: p,
    main: p + "v36",
    hw: p + "v36-hw",
    bak: p + "v36-rawbak",
    legacy: p + "explore-v1",
    nolegacy: p + "v36-nolegacy",
    care: p + "v36-care",
    rare: p + "rare",
    rareHw: p + "rare-hw",
    ask: p + "ask",
    explore: p + "v36-explore",
    kind: p + "card-only",
    bakFile: p + "card-bak.json"
  };
}

function wordsBootScript() {
  return [
    "  var LANDS = [\"森林\", \"沙灘\", \"花海\", \"秋林\", \"雪地\", \"暮色\", \"水晶洞\", \"星空\", \"竹林\", \"珊瑚灣\", \"彩虹谷\"];",
    "  var PET_IDS = [7, 20, 1, 0, 32, 21, 35];",
    "  var PET_NAMES = [\"妙蛙種子\", \"噴火龍\", \"傑尼龜\", \"比卡超\", \"耿鬼\", \"伊貝\", \"阿羅拉椰蛋樹\"];",
    "  var WORDS = (root.AlphaHum && root.AlphaHum.buildWords) ? root.AlphaHum.buildWords(root.AlphaQuestions) : [];",
    "  var TOPICS = (root.AlphaHum && root.AlphaHum.landTopics) ? root.AlphaHum.landTopics(root.AlphaQuestions) : [];",
    "  var i;",
    "  if (!TOPICS.length) TOPICS = [\"試玩\", \"\", \"\", \"\", \"試玩\", \"\", \"\", \"\", \"\", \"\", \"\"];",
    "  for (i = 0; i < TOPICS.length; i++) {",
    "    if (!TOPICS[i]) TOPICS[i] = \"未有題目\";",
    "  }",
    "  function petIndex(pet) {",
    "    pet = Number(pet);",
    "    if (!isFinite(pet)) return -1;",
    "    pet = pet | 0;",
    "    if (pet < 0 || pet > 6) return -1;",
    "    return pet;",
    "  }",
    "  root.TOPICS = TOPICS;",
    "  root.LANDS = LANDS;",
    "  root.WORDS = WORDS;",
    "  root.petId = function (pet) {",
    "    var i = petIndex(pet);",
    "    return i < 0 ? -1 : PET_IDS[i];",
    "  };",
    "  root.petName = function (pet) {",
    "    var i = petIndex(pet);",
    "    return i < 0 ? \"\" : PET_NAMES[i];",
    "  };"
  ].join("\n");
}

function injectHead(html) {
  const block = [
    "  <title>" + TITLE + "</title>",
    "  <link rel=\"stylesheet\" href=\"cloze.css" + CACHE + "\">",
    "  <script src=\"questions.js" + CACHE + "\"></script>",
    "  <script src=\"game.js" + CACHE + "\"></script>",
    "  <script src=\"cloze.js" + CACHE + "\"></script>",
    "  <link rel=\"icon\" href=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' rx='3' fill='%230f6f86'/></svg>\">",
    "  <!-- AlphaCloze overlay -->"
  ].join("\n");
  html = replaceKarsonRefresh(html);
  html = replaceOnce(html, "  <title>讀字冒險</title>", block, "title");
  html = replaceOnce(
    html,
    "<meta name=\"apple-mobile-web-app-title\" content=\"讀字冒險\">",
    "<meta name=\"apple-mobile-web-app-title\" content=\"" + TITLE + "\">",
    "apple title"
  );
  return html;
}

function replaceWordsModule(html) {
  const startMark = "  var TOPICS = [\"情緒\", \"神態\", \"性格\", \"食物\", \"物品\", \"顏色\", \"時間\", \"人物\", \"地點\", \"事件\", \"天氣\"];";
  const endMark = "  root.petName = function (pet) {\n    var i = petIndex(pet);\n    return i < 0 ? \"\" : PET_NAMES[i];\n  };";
  const start = html.indexOf(startMark);
  if (start < 0) fail("WORDS module start missing");
  const end = html.indexOf(endMark, start);
  if (end < 0) fail("WORDS module end missing");
  html = html.slice(0, start) + wordsBootScript() + html.slice(end + endMark.length);
  html = replaceHugeLine(html, "  var CLIPS = [", "  var CLIPS = [];", "CLIPS");
  html = replaceOnce(
    html,
    "  root.say = function (id) {\n    id = Number(id);\n    if (!isFinite(id)) return;\n    id = id | 0;\n    var words = root.WORDS || [];\n    var item = words[id];\n    var word = item && item.word ? String(item.word) : \"\";\n    var src = CLIPS[id];",
    "  root.say = function () { return; };\n  if (false) {\n    var src = \"\";",
    "say()"
  );
  return html;
}

function rewriteKeys(html, K) {
  html = replaceAll(html, "xiaolong-v36-nolegacy", K.nolegacy, "nolegacy", 2);
  html = replaceAll(html, "xiaolong-v36-rawbak", K.bak, "rawbak", 2);
  html = replaceAll(html, "xiaolong-v36-explore", K.explore, "explore", 2);
  html = replaceAll(html, "xiaolong-v36-care", K.care, "care", 2);
  html = replaceAll(html, "xiaolong-v36-hw", K.hw, "hw", 3);
  html = replaceAll(html, "xiaolong-explore-v1", K.legacy, "legacy", 1);
  html = replaceAll(html, "xiaolong-ask36", K.ask, "ask", 2);
  html = replaceAll(html, "xiaolong-card-only", K.kind, "kind", 1);
  html = replaceAll(html, "xiaolong-card-bak.json", K.bakFile, "bak file", 1);
  html = replaceAll(html, "xiaolong-v36", K.main, "main", 3);
  html = replaceAll(html, "v36-rare-hw", K.rareHw, "rare hw", 2);
  html = replaceAll(html, "\"v36-rare\"", "\"" + K.rare + "\"", "rare key", 2);
  if (html.indexOf("xiaolong-") >= 0) fail("xiaolong key leftover");
  if (html.indexOf("\"v36-rare\"") >= 0) fail("v36-rare leftover");
  return html;
}

function disableLegacy(html) {
  html = replaceOnce(
    html,
    "  function mergeLegacy38(dst) {\n    var s = store();\n    var raw, caught, map, i, w, at;\n    if (!s) return;",
    "  function mergeLegacy38(dst) {\n    return;\n    var s = store();\n    var raw, caught, map, i, w, at;\n    if (!s) return;",
    "legacy import"
  );
  html = replaceHugeLine(
    html,
    "  var WORDS33 = ",
    "  var WORDS33 = (root.WORDS || []).map(function (w) { return w && w.word ? String(w.word) : \"\"; });",
    "WORDS33"
  );
  html = replaceOnce(html, "    return n > 0 ? n : NWORD;", "    return n > 0 ? n : 0;", "nWords fallback");
  html = replaceFirst(html, "  var NWORD = 399;", "  var NWORD = (root.WORDS && root.WORDS.length) ? root.WORDS.length : 0;", "Trip NWORD");
  html = replaceOnce(html, "  var NWORD = 399;", "  var NWORD = (root.WORDS && root.WORDS.length) ? root.WORDS.length : 0;", "choose39 NWORD");
  html = replaceOnce(html, "  var WORDS_N = 399;", "  var WORDS_N = (root.WORDS && root.WORDS.length) ? root.WORDS.length : 0;", "WORDS_N");
  html = replaceOnce(html, "    return w && w.length ? w.length : WORDS_N;", "    return w && w.length ? w.length : 0;", "wordCount");
  html = replaceOnce(html, "  var TOTAL = 399;", "  var TOTAL = (root.WORDS && root.WORDS.length) ? root.WORDS.length : 0;", "Prize TOTAL");
  html = replaceOnce(
    html,
    "      var sum = T && T.counts ? T.counts() : { got: 0, total: 399 };",
    "      var sum = T && T.counts ? T.counts() : { got: 0, total: 0 };",
    "hud total fallback"
  );
  html = replaceOnce(
    html,
    "      var total = sum.total | 0 || 399;",
    "      var total = sum.total | 0;",
    "hud total 399"
  );
  return html;
}

function rewriteCopy(html, trial) {
  const pairs = [
    ["<a id=\"karsonBack\" class=\"karsonBack\" href=\"../Karson_Learn.html\" hidden>回學習首頁</a>",
      "<a id=\"karsonBack\" class=\"karsonBack\" href=\"../Alpha_Learn.html\">回學習首頁</a>"],
    ["<h2 id=\"askTitle\">請讀出嚟</h2>", "<h2 id=\"askTitle\">填充題</h2>"],
    ["<p class=\"hint\" id=\"askHint\">試吓自己讀，再聽讀音對一對。</p>", "<p class=\"hint\" id=\"askHint\">諗吓每格填咩。</p>"],
    ["<p class=\"hint\">加油！正確讀音係</p>", "<p class=\"hint\">正確答案係</p>"],
    ["<h2 id=\"winTitle\">讀啱喇</h2>", "<h2 id=\"winTitle\">答啱喇</h2>"],
    ["<button type=\"button\" class=\"big\" id=\"sayBtn\">聽讀音</button>",
      "<button type=\"button\" class=\"big\" id=\"sayBtn\" hidden>填充</button>"],
    ["<button type=\"button\" class=\"big\" id=\"okBtn\">✓ 讀啱咗</button>",
      "<button type=\"button\" class=\"big\" id=\"okBtn\" hidden>✓ 答啱咗</button>"],
    ["<button type=\"button\" class=\"big\" id=\"noBtn\">✗ 未識讀</button>",
      "<button type=\"button\" class=\"big\" id=\"noBtn\" hidden>✗ 未答啱</button>"],
    ["<button type=\"button\" id=\"missReplay\">再聽一次</button>",
      "<button type=\"button\" id=\"missReplay\" hidden>再睇一次</button>"],
    ["<button type=\"button\" class=\"big\" id=\"replayBtn\">再聽一次</button>",
      "<button type=\"button\" class=\"big\" id=\"replayBtn\" hidden>再睇一次</button>"],
    ["msg = o === \"miss\" ? \"未識讀，隔關再試\" : \"已讀啱 ✓\";",
      "msg = o === \"miss\" ? ((window.AlphaDeck && window.AlphaDeck.trial) ? \"未答啱，試玩再試\" : \"未答啱，隔關再試\") : \"已答啱 ✓\";"],
    ["<span class=\"ln\" id=\"locName\">森林</span>",
      trial
        ? "<span class=\"ln\" id=\"locName\">森林</span>"
        : "<span class=\"ln\" id=\"locName\">" + officialLessonLabel(0) + "</span>"],
    ["<span class=\"sub\" id=\"locMeta\">情緒 · 第1輪 0/0</span>",
      trial
        ? "<span class=\"sub\" id=\"locMeta\">試玩 · 第1輪 0/0</span>"
        : "<span class=\"sub\" id=\"locMeta\">" + OFFICIAL_LANDS[0] + " · 第1輪 0/0</span>"],
    ["var FALLBACK_TOPICS = [\"情緒\", \"神態\", \"性格\", \"食物\", \"物品\", \"顏色\", \"時間\", \"人物\", \"地點\", \"事件\", \"天氣\"];",
      "var FALLBACK_TOPICS = (root.TOPICS && root.TOPICS.length) ? root.TOPICS : [\"試玩\"];"],
    ["    var TOPICS = [\"情緒\", \"神態\", \"性格\", \"食物\", \"物品\", \"顏色\", \"時間\", \"人物\", \"地點\", \"事件\", \"天氣\"];",
      "    var TOPICS = (window.TOPICS && window.TOPICS.length) ? window.TOPICS : [\"試玩\"];"],
    ["return { id: id, word: \"詞語\", topics: [], pet: id };",
      "return { id: id, word: \"題目\", topics: [], pet: id };"],
    ["return s || \"詞語\";", "return s || \"題目\";"],
    ["'<p class=\"rr-guide\">讀啱詞語有機會得到隱藏卡。未得到嘅只顯示剪影。撳已收藏嘅卡可以睇詳情同再聽讀音。</p>' +",
      "'<p class=\"rr-guide\">答啱題目有機會得到隱藏卡。未得到嘅只顯示剪影。撳已收藏嘅卡可以睇詳情。</p>' +"],
    ["'<p class=\"rr-sub\">跟住讀一次，記得更實。</p>' +",
      "'<p class=\"rr-sub\">再睇一次題目，記得更實。</p>' +"],
    ["'<button type=\"button\" class=\"rr-btn rr-btn-hear\" data-rr-hear=\"' + (rec.id | 0) + '\">再聽讀音</button>' +",
      "'' +"],
    ["'<div><h1 class=\"pz-title\" id=\"pzAlbumTitle\">字卡冊</h1>' +",
      "'<div><h1 class=\"pz-title\" id=\"pzAlbumTitle\">題目卡冊</h1>' +"],
    ["'<p class=\"pz-guide\">撳已儲到嘅卡可以睇詳情同再聽讀音。未儲到嘅卡唔會顯示詞語。</p>' +",
      "'<p class=\"pz-guide\">撳已儲到嘅卡可以睇詳情。未儲到嘅卡唔會顯示題目。</p>' +"],
    ["'<h1 class=\"pz-title\" id=\"pzDetailTitle\">詞語卡</h1>' +",
      "'<h1 class=\"pz-title\" id=\"pzDetailTitle\">題目卡</h1>' +"],
    ["'<button type=\"button\" class=\"pz-btn pz-btn-ghost\" data-pz-back=\"1\">返回字卡冊</button>' +",
      "'<button type=\"button\" class=\"pz-btn pz-btn-ghost\" data-pz-back=\"1\">返回題目卡冊</button>' +"],
    ["'<p class=\"pz-sub\">' + esc(petTitle(pet)) + \" · \" + esc(wordOf(id)) + \"。跟住讀一次，記得更實。</p>\" +",
      "'<p class=\"pz-sub\">' + esc(petTitle(pet)) + \" · \" + esc(wordOf(id)) + \"。</p>\" +"],
    ["'<button type=\"button\" class=\"pz-btn pz-btn-hear\" data-pz-hear=\"' + id + '\">再聽讀音</button>' +",
      "'' +"],
    ["$(\"celeTitle\").textContent = \"全部讀完\";", "$(\"celeTitle\").textContent = \"全部答完\";"],
    ["$(\"celeText\").textContent = \"399 張卡儲齊喇！再讀啱一次，就會得到第二粒星。\";",
      "$(\"celeText\").textContent = ((window.WORDS && window.WORDS.length) || 0) + \" 張卡儲齊喇！再答啱一次，就會得到第二粒星。\";"],
    ["toast(\"撳地圖上嘅字嚟練習\");", "toast(\"撳地圖上嘅題目嚟練習\");"],
    ["return \"字卡 \" + countMarks(pack.marks) + \" · 稀有卡 \" + countOwned(pack.rare.owned);",
      "return \"題目卡 \" + countMarks(pack.marks) + \" · 稀有卡 \" + countOwned(pack.rare.owned);"],
    ["preview.textContent = \"檔案字卡 \" + info.fileMarks + \"、稀有卡 \" + info.fileRare +",
      "preview.textContent = \"檔案題目卡 \" + info.fileMarks + \"、稀有卡 \" + info.fileRare +"],
    ["\"。匯入後新增字卡 \" + info.addMarks + \"、提升 \" + info.raiseMarks +",
      "\"。匯入後新增題目卡 \" + info.addMarks + \"、提升 \" + info.raiseMarks +"],
    ["var HINT = \"EN 答英文，其他讀中文。讀啱 5 個詞有徽章！\";",
      trial
        ? "var HINT = \"試玩 · 撳精靈，心入面諗答案。全部答啱就有卡！\";"
        : "var HINT = \"撳一隻精靈，答填充題。答啱 5 題就有徽章！\";"],
  ];
  pairs.forEach(function (pair) {
    html = replaceOnce(html, pair[0], pair[1], pair[0].slice(0, 60));
  });
  html = replaceRelBadge(html);
  html = rewriteWinAdoptCopy(html);
  html = replaceOnce(
    html,
    "    function wordOf(id) {\n      var w = window.WORDS && window.WORDS[id];\n      return w && w.word ? w.word : (\"字\" + id);\n    }",
    "    function wordOf(id) {\n      if (window.AlphaHum && window.AlphaHum.titleOf) return window.AlphaHum.titleOf(id) || (\"題\" + id);\n      var w = window.WORDS && window.WORDS[id];\n      return w && w.word ? w.word : (\"題\" + id);\n    }",
    "encounter wordOf"
  );
  html = replaceOnce(
    html,
    "    function canGo(lv) { return !!window.Trip && lv >= 0 && lv < 11; }",
    "    function canGo(lv) {\n      if (!window.Trip || lv < 0 || lv > 10) return false;\n      if (window.AlphaHum && window.AlphaHum.landHasItems) return window.AlphaHum.landHasItems(lv);\n      var p = window.Trip.progress ? window.Trip.progress(lv) : { total: 0 };\n      return (p.total | 0) > 0;\n    }",
    "canGo"
  );
  html = replaceOnce(
    html,
    "  function hardAssign(order) {\n    var buckets = [];\n    var i;\n    for (i = 0; i < NLV; i++) buckets[i] = [];\n    for (i = 0; i < order.length; i++) buckets[i % NLV].push(order[i]);\n    return buckets;\n  }",
    "  function hardAssign(order) {\n    var buckets = [];\n    var i;\n    for (i = 0; i < NLV; i++) buckets[i] = [];\n    for (i = 0; i < order.length; i++) buckets[i % NLV].push(order[i]);\n    for (i = 0; i < NLV; i++) {\n      if (!buckets[i].length && order.length) buckets[i] = order.slice();\n    }\n    return buckets;\n  }",
    "hardAssign"
  );
  return html;
}

function rewriteWinAdoptCopy(html) {
  html = replaceIfPresent(
    html,
    "再讀啱同一種就可以再遇見。",
    "再答啱同一題就可以再遇見。",
    "care rematch copy"
  );
  html = replaceIfPresent(
    html,
    "(care.newPet ? \"遇見新朋友\" : \"讀啱喇\")",
    "(care.newPet ? \"遇見新朋友\" : \"答啱喇\")",
    "win title js"
  );
  html = replaceAllIfPresent(html, "再讀啱就可以再遇見。", "再答啱就可以再遇見。", "care flee rematch");
  html = replaceAllIfPresent(html, "再讀啱同一題就可以再遇見。", "再答啱同一題就可以再遇見。", "care rematch question");
  html = replaceAllIfPresent(html, "再讀啱同一種就可以再遇見。", "再答啱同一題就可以再遇見。", "care rematch leftover");
  html = replaceAllIfPresent(html, "\"讀啱喇\"", "\"答啱喇\"", "win title leftover");
  html = replaceAllIfPresent(html, "'讀啱喇'", "'答啱喇'", "win title leftover single");
  if (html.indexOf("讀啱") >= 0) fail("reading win/adopt leftover");
  return html;
}

function rewriteQuiz(html, trial) {
  html = replaceOnce(
    html,
    "      if (askClockDue()) ok = false;\n      cancelAskClock();",
    "      cancelAskClock();",
    "ignore expiry auto-miss"
  );
  html = replaceOnce(
    html,
    "    function openAsk(id, isPractice, keepDeadline) {\n      if (busy) return;\n      busy = true;\n      judged = false;\n      rolled = false;\n      practice = !!isPractice;\n      encId = id | 0;\n      pauseOn();\n      $(\"askTitle\").textContent = practice ? \"練習讀字\" : \"請讀出嚟\";\n      $(\"askWord\").textContent = wordOf(encId);\n      $(\"askHint\").textContent = \"試吓自己讀，再聽讀音對一對。\";\n      $(\"judgeRow\").style.display = \"flex\";\n      show(\"askMask\"); if(window.Encounter)window.Encounter.show(encId);\n      startAskClock(keepDeadline);\n      if (askClock.on && (!practice || (window.Trip && window.Trip.gap))) askPendSave(encId, askClock.deadline);\n    }",
    "    function openAsk(id, isPractice, keepRevealed) {\n      if (busy) return;\n      busy = true;\n      judged = false;\n      rolled = false;\n      practice = !!isPractice;\n      encId = id | 0;\n      pauseOn();\n      hide(\"askMask\");\n      if (!(window.AlphaHum && window.AlphaHum.openQuiz && window.AlphaHum.openQuiz({\n        id: encId,\n        practice: practice,\n        revealed: keepRevealed === true,\n        onGrade: function (ok, grades) { onJudge(!!ok, grades); }\n      }))) {\n        pauseOff();\n        busy = false;\n        judged = false;\n        encId = -1;\n        toast(\"填充題未能打開\");\n      }\n    }",
    "openAsk"
  );
  html = replaceOnce(
    html,
    "    function restorePendingAsk() {\n      var p, due;\n      if (askPendBooted) return;\n      askPendBooted = true;\n      p = askPendRead();\n      if (!p) return;\n      if (!askPendValid(p)) {\n        askPendClear();\n        return;\n      }\n      if (busy) return;\n      due = askPendDeadline(p.deadline);\n      openAsk(p.id | 0, !!p.gap, due);\n    }",
    "    function restorePendingAsk() {\n      if (askPendBooted) return;\n      askPendBooted = true;\n      if (window.AlphaHum && window.AlphaHum.restorePending) {\n        window.AlphaHum.restorePending(function (id, gap, revealed) {\n          if (busy) return;\n          openAsk(id, !!gap, revealed === true);\n        });\n        return;\n      }\n    }",
    "restorePendingAsk"
  );
  html = replaceOnce(
    html,
    "              $(\"missWord\").textContent = wordOf(id);\n              say(id);\n              show(\"missMask\");",
    "              if (window.AlphaHum && window.AlphaHum.paintMiss) window.AlphaHum.paintMiss(id);\n              else $(\"missWord\").textContent = (window.AlphaHum && window.AlphaHum.fullSentence(window.AlphaHum.questionOf(id))) || wordOf(id);\n              show(\"missMask\");",
    "gap miss 1"
  );
  html = replaceOnce(
    html,
    "            $(\"missWord\").textContent = wordOf(id);\n            say(id);\n            show(\"missMask\");",
    "            if (window.AlphaHum && window.AlphaHum.paintMiss) window.AlphaHum.paintMiss(id);\n            else $(\"missWord\").textContent = (window.AlphaHum && window.AlphaHum.fullSentence(window.AlphaHum.questionOf(id))) || wordOf(id);\n            show(\"missMask\");",
    "gap miss 2"
  );
  html = replaceOnce(
    html,
    "        $(\"missWord\").textContent = wordOf(id);\n        say(id);\n        show(\"missMask\");",
    "        if (window.AlphaHum && window.AlphaHum.paintMiss) window.AlphaHum.paintMiss(id);\n        else $(\"missWord\").textContent = (window.AlphaHum && window.AlphaHum.fullSentence(window.AlphaHum.questionOf(id))) || wordOf(id);\n        show(\"missMask\");",
    "judge miss"
  );
  html = replaceOnce(
    html,
    "      $(\"winWord\").textContent = wordOf(id);",
    "      if (window.AlphaHum && window.AlphaHum.paintWin) window.AlphaHum.paintWin(id);\n      else $(\"winWord\").textContent = wordOf(id);",
    "win sentence paint"
  );
  html = replaceOnce(
    html,
    "      paintHud();\n      if (window.World && typeof window.World.mount === \"function\") {",
    "      if (window.AlphaHum && window.AlphaHum.hideWordUi) window.AlphaHum.hideWordUi();\n      if (window.AlphaHum && window.AlphaHum.ensureOpenLand) window.AlphaHum.ensureOpenLand();\n      paintHud();\n      if (window.AlphaHum && window.AlphaHum.paintTrial) window.AlphaHum.paintTrial();\n      if (window.World && typeof window.World.mount === \"function\") {",
    "boot helpers"
  );
  html = replaceOnce(
    html,
    "    if (!take.length && waitingMisses().length) {\n      /* Never reoffer waiting misses in N+1, even if the pool is exhausted. */\n      take = gapFill(level);\n      if (take.length) {\n        state.gap = true;\n        state.gapSeen = [];\n      }\n    }",
    "    if (!take.length && waitingMisses().length) {\n      /* Never reoffer waiting misses in N+1, even if the pool is exhausted. */\n      take = gapFill(level);\n      if (take.length) {\n        state.gap = true;\n        state.gapSeen = [];\n      } else if (root.AlphaDeck && root.AlphaDeck.trial) {\n        /* Trial-only: one demo question can leave gapFill with no practice target. */\n        take = waitingMisses().slice(0, CAP);\n        for (i = 0; i < take.length; i++) setSkip(take[i], 0);\n        state.gap = false;\n        state.gapSeen = [];\n        state.trialRetry = take.length > 0;\n      }\n    } else {\n      state.trialRetry = false;\n    }",
    "trial retry"
  );
  html = replaceOnce(
    html,
    "    get gap() { return !!state.gap; },",
    "    get gap() { return !!state.gap; },\n    get trialRetry() { return !!state.trialRetry; },",
    "trialRetry getter"
  );
  html = replaceOnce(
    html,
    "    function onGate(delta) {\n      var T = window.Trip;\n      if (!T || busy) return;\n      var next = (T.level | 0) + (delta | 0);\n      if (!canGo(next)) {\n        toast(\"未開下一區\");\n        return;\n      }\n      T.move(next);\n      refreshIfChanged();\n    }",
    "    function onGate(delta) {\n      var T = window.Trip;\n      var next, step;\n      if (!T || busy) return;\n      step = (delta | 0) < 0 ? -1 : 1;\n      next = (T.level | 0) + step;\n      while (next >= 0 && next < 11 && !canGo(next)) next += step;\n      if (next < 0 || next > 10 || !canGo(next)) {\n        toast(\"未開下一區\");\n        return;\n      }\n      T.move(next);\n      refreshIfChanged();\n    }",
    "skip empty gates"
  );
  html = replaceOnceOrFn(
    html,
    "  function drawPortals(ctx, g, level, b, W, H) {\n    var n, dest, sp, L = lands();\n    if (!g) return;\n    if (level > 0) {\n      n = nodeOf(g, g.prev);\n      dest = L[Math.max(0, level - 1)] || \"\";\n      if (n) {\n        drawGateMark(ctx, n, true, b);\n        sp = signPos(n, true, W, H);\n        drawSignpost(ctx, sp.x, sp.y, true, dest, b);\n      }\n    }\n    if (level < 10) {\n      n = nodeOf(g, g.next);\n      dest = L[Math.min(10, level + 1)] || \"\";\n      if (n) {\n        drawGateMark(ctx, n, false, b);\n        sp = signPos(n, false, W, H);\n        drawSignpost(ctx, sp.x, sp.y, false, dest, b);\n      }\n    }\n  }",
    "  function eligibleLand(level, step) {\n    var dir = (step | 0) < 0 ? -1 : 1;\n    var next = (level | 0) + dir;\n    var T = root.Trip || (typeof window !== \"undefined\" ? window.Trip : null);\n    var Hum = root.AlphaHum || (typeof window !== \"undefined\" ? window.AlphaHum : null);\n    var p;\n    while (next >= 0 && next < 11) {\n      if (T && next >= 0 && next <= 10) {\n        if (Hum && typeof Hum.landHasItems === \"function\") {\n          if (Hum.landHasItems(next)) return next;\n        } else {\n          p = T.progress ? T.progress(next) : { total: 0 };\n          if ((p.total | 0) > 0) return next;\n        }\n      }\n      next += dir;\n    }\n    return -1;\n  }\n  function drawPortals(ctx, g, level, b, W, H) {\n    var n, dest, sp, L = lands();\n    var prevLv, nextLv;\n    if (!g) return;\n    prevLv = eligibleLand(level, -1);\n    nextLv = eligibleLand(level, 1);\n    if (prevLv >= 0) {\n      n = nodeOf(g, g.prev);\n      dest = L[prevLv] || \"\";\n      if (n) {\n        drawGateMark(ctx, n, true, b);\n        sp = signPos(n, true, W, H);\n        drawSignpost(ctx, sp.x, sp.y, true, dest, b);\n      }\n    }\n    if (nextLv >= 0) {\n      n = nodeOf(g, g.next);\n      dest = L[nextLv] || \"\";\n      if (n) {\n        drawGateMark(ctx, n, false, b);\n        sp = signPos(n, false, W, H);\n        drawSignpost(ctx, sp.x, sp.y, false, dest, b);\n      }\n    }\n  }",
    "drawPortals",
    "  function eligibleLand(level, step) {\n    var dir = (step | 0) < 0 ? -1 : 1;\n    var next = (level | 0) + dir;\n    var T = root.Trip || (typeof window !== \"undefined\" ? window.Trip : null);\n    var Hum = root.AlphaHum || (typeof window !== \"undefined\" ? window.AlphaHum : null);\n    var p;\n    while (next >= 0 && next < 11) {\n      if (T && next >= 0 && next <= 10) {\n        if (Hum && typeof Hum.landHasItems === \"function\") {\n          if (Hum.landHasItems(next)) return next;\n        } else {\n          p = T.progress ? T.progress(next) : { total: 0 };\n          if ((p.total | 0) > 0) return next;\n        }\n      }\n      next += dir;\n    }\n    return -1;\n  }\n  function drawPortals(ctx, g, level, b, W, H) {\n    var n, dest, sp, L = lands();\n    var prevLv, nextLv;\n    if (!g) return;\n    prevLv = eligibleLand(level, -1);\n    nextLv = eligibleLand(level, 1);\n    if (prevLv >= 0) {\n      n = nodeOf(g, g.prev);\n      dest = L[prevLv] || \"\";\n      if (n) {\n        drawGateMark(ctx, n, true, b);\n        sp = signPos(n, true, W, H);\n        drawSignpost(ctx, sp.x, sp.y, true, dest, b);\n      }\n    }\n    if (nextLv >= 0) {\n      n = nodeOf(g, g.next);\n      dest = L[nextLv] || \"\";\n      if (n) {\n        drawGateMark(ctx, n, false, b);\n        sp = signPos(n, false, W, H);\n        drawSignpost(ctx, sp.x, sp.y, false, dest, b);\n      }\n    }\n  }",
    "eligible drawPortals"
  );
  if (html.indexOf("eligibleLand(S.level, -1) >= 0 && typeof S.onGate") < 0) {
    const fireFrom = "    if (nodeId === g.prev && S.level > 0 && typeof S.onGate === \"function\") {\n      S.arriveLock = nodeId;\n      S.onGate(-1);\n    }\n    if (nodeId === g.next && S.level < 10 && typeof S.onGate === \"function\") {\n      S.arriveLock = nodeId;\n      S.onGate(1);\n    }";
    const fireTo = "    if (nodeId === g.prev && eligibleLand(S.level, -1) >= 0 && typeof S.onGate === \"function\") {\n      S.arriveLock = nodeId;\n      S.onGate(-1);\n    }\n    if (nodeId === g.next && eligibleLand(S.level, 1) >= 0 && typeof S.onGate === \"function\") {\n      S.arriveLock = nodeId;\n      S.onGate(1);\n    }";
    if (html.indexOf(fireFrom) >= 0) html = replaceOnce(html, fireFrom, fireTo, "eligible fireArrive");
    else {
      html = html.replace(
        /if \(nodeId === g\.prev && S\.level > 0 && typeof S\.onGate === "function"\)/,
        "if (nodeId === g.prev && eligibleLand(S.level, -1) >= 0 && typeof S.onGate === \"function\")"
      );
      html = html.replace(
        /if \(nodeId === g\.next && S\.level < 10 && typeof S\.onGate === "function"\)/,
        "if (nodeId === g.next && eligibleLand(S.level, 1) >= 0 && typeof S.onGate === \"function\")"
      );
      if (html.indexOf("eligibleLand(S.level, -1) >= 0 && typeof S.onGate") < 0) fail("missing eligible fireArrive");
    }
  }
  html = replaceOnceOrFn(
    html,
    "  function hitGate(x, y) {\n    var g = S.g, n, r = 28, sp;\n    if (!g) return 0;\n    if (S.level > 0) {\n      n = nodeOf(g, g.prev);\n      if (n && dist2(x, y, n.x, n.y) <= r * r) return -1;\n      sp = signPos(n, true, S.cssW, S.cssH);\n      if (n && dist2(x, y, sp.x, sp.y - 12) <= 52 * 52) return -1;\n    }\n    if (S.level < 10) {\n      n = nodeOf(g, g.next);\n      if (n && dist2(x, y, n.x, n.y) <= r * r) return 1;\n      sp = signPos(n, false, S.cssW, S.cssH);\n      if (n && dist2(x, y, sp.x, sp.y - 12) <= 52 * 52) return 1;\n    }\n    return 0;\n  }",
    "  function hitGate(x, y) {\n    var g = S.g, n, r = 28, sp;\n    if (!g) return 0;\n    if (eligibleLand(S.level, -1) >= 0) {\n      n = nodeOf(g, g.prev);\n      if (n && dist2(x, y, n.x, n.y) <= r * r) return -1;\n      sp = signPos(n, true, S.cssW, S.cssH);\n      if (n && dist2(x, y, sp.x, sp.y - 12) <= 52 * 52) return -1;\n    }\n    if (eligibleLand(S.level, 1) >= 0) {\n      n = nodeOf(g, g.next);\n      if (n && dist2(x, y, n.x, n.y) <= r * r) return 1;\n      sp = signPos(n, false, S.cssW, S.cssH);\n      if (n && dist2(x, y, sp.x, sp.y - 12) <= 52 * 52) return 1;\n    }\n    return 0;\n  }",
    "hitGate",
    "  function hitGate(x, y) {\n    var g = S.g, n, r = 28, sp;\n    if (!g) return 0;\n    if (eligibleLand(S.level, -1) >= 0) {\n      n = nodeOf(g, g.prev);\n      if (n && dist2(x, y, n.x, n.y) <= r * r) return -1;\n      sp = signPos(n, true, S.cssW, S.cssH);\n      if (n && dist2(x, y, sp.x, sp.y - 12) <= 52 * 52) return -1;\n    }\n    if (eligibleLand(S.level, 1) >= 0) {\n      n = nodeOf(g, g.next);\n      if (n && dist2(x, y, n.x, n.y) <= r * r) return 1;\n      sp = signPos(n, false, S.cssW, S.cssH);\n      if (n && dist2(x, y, sp.x, sp.y - 12) <= 52 * 52) return 1;\n    }\n    return 0;\n  }",
    "eligible hitGate"
  );
  html = replaceOnce(
    html,
    "      for (i = 0; i < 11; i++) {\n        p = T && T.progress ? T.progress(i) : { n: 0, total: 0 };\n        locked = !canGo(i);\n        btn = document.createElement(\"button\");\n        btn.type = \"button\";\n        btn.className = (T && T.level === i ? \"now\" : \"\") + (locked ? \" lock\" : \"\");\n        btn.innerHTML = (L[i] || \"\") + \"<small>\" + ((T && T.mode === \"hard\") ? \"混合挑戰\" : topics()[i]) + \" \" + p.n + \"/\" + p.total + (locked ? \" · 未開\" : \"\") + \"</small>\";\n        btn.setAttribute(\"data-lv\", String(i));\n        grid.appendChild(btn);\n      }",
    "      for (i = 0; i < 11; i++) {\n        p = T && T.progress ? T.progress(i) : { n: 0, total: 0 };\n        locked = !canGo(i);\n        if (locked || !(p.total | 0)) continue;\n        btn = document.createElement(\"button\");\n        btn.type = \"button\";\n        btn.className = (T && T.level === i ? \"now\" : \"\");\n        btn.innerHTML = ((T && T.mode === \"hard\") ? (L[i] || \"\") : (topics()[i] || L[i] || \"\")) + \"<small>\" + ((T && T.mode === \"hard\") ? \"混合挑戰\" : (L[i] || \"\")) + \" \" + p.n + \"/\" + p.total + \"</small>\";\n        btn.setAttribute(\"data-lv\", String(i));\n        grid.appendChild(btn);\n      }",
    "active maps only"
  );
  html = replaceOnce(
    html,
    "      $(\"locName\").textContent = L[lv] || \"森林\";",
    "      $(\"locName\").textContent = ((T && T.mode === \"hard\") ? (L[lv] || \"森林\") : (P[lv] || L[lv] || \"森林\"));",
    "locName lesson"
  );
  html = replaceOnce(
    html,
    "      $(\"locMeta\").textContent = ((T && T.mode === \"hard\") ? \"混合挑戰\" : P[lv]) + \" · \" + rtxt + \" \" + p.n + \"/\" + p.total +",
    "      $(\"locMeta\").textContent = ((T && T.mode === \"hard\") ? \"混合挑戰\" : (L[lv] || \"\")) + \" · \" + rtxt + \" \" + p.n + \"/\" + p.total +",
    "locMeta region"
  );
  html = replaceOnce(
    html,
    "        T.setMode(T.mode === \"hard\" ? \"easy\" : \"hard\");\n        refreshIfChanged();",
    "        T.setMode(T.mode === \"hard\" ? \"easy\" : \"hard\");\n        if (window.AlphaHum && window.AlphaHum.ensureOpenLand) window.AlphaHum.ensureOpenLand();\n        refreshIfChanged();",
    "mode keep open land"
  );
  html = replaceOnce(
    html,
    "      $(\"rareBtn\").setAttribute(\"aria-label\", \"閃卡 \" + (ri.count | 0) + (ri.total ? \" / \" + (ri.total | 0) : \"\"));\n    }",
    "      $(\"rareBtn\").setAttribute(\"aria-label\", \"閃卡 \" + (ri.count | 0) + (ri.total ? \" / \" + (ri.total | 0) : \"\"));\n      if (window.AlphaHum && window.AlphaHum.paintTrial) window.AlphaHum.paintTrial();\n    }",
    "paint trial hud"
  );
  if (trial) {
    html = replaceOnce(html, "<h2 id=\"missTitle\">隔一關再試</h2>", "<h2 id=\"missTitle\">試玩再試</h2>", "trial miss title");
    html = replaceOnce(
      html,
      "? \"隔一關再試之前，先練習已識嘅字。\"\n          : \"隔一關再試之前，先讀幾個其他字。\";",
      "? \"試玩再試之前，可以再睇一次呢題。\"\n          : \"試玩再試之前，可以再睇一次呢題。\";",
      "trial gap hint"
    );
  } else {
    html = replaceOnce(
      html,
      "? \"隔一關再試之前，先練習已識嘅字。\"\n          : \"隔一關再試之前，先讀幾個其他字。\";",
      "? \"隔一關再試之前，先練習已識嘅題目。\"\n          : \"隔一關再試之前，先答幾題其他題目。\";",
      "official gap hint"
    );
  }
  html = replaceOnce(
    html,
    "  function fromKarson() {\n    try {\n      return new URLSearchParams(String(location.search || \"\")).get(\"from\") === \"karson\";\n    } catch (e) {\n      return false;\n    }\n  }\n  function mountBack() {\n    var a = document.getElementById(\"karsonBack\");\n    if (!a) return;\n    a.setAttribute(\"href\", \"../Karson_Learn.html\");\n    if (fromKarson()) a.removeAttribute(\"hidden\");\n    else a.setAttribute(\"hidden\", \"\");\n  }",
    "  function mountBack() {\n    var a = document.getElementById(\"karsonBack\");\n    if (!a) return;\n    a.setAttribute(\"href\", \"../Alpha_Learn.html\");\n    a.removeAttribute(\"hidden\");\n  }",
    "back link"
  );
  html = replaceOnce(
    html,
    "  var src = document.querySelector(\"script[data-karson-release]\");\n  var badge = document.getElementById(\"relBadge\");\n  function paint() {\n    var ver = src ? String(src.getAttribute(\"data-karson-release\") || \"\").trim() : \"\";\n    if (badge && ver) badge.textContent = ver;\n  }",
    "  var badge = document.getElementById(\"relBadge\");\n  function paint() {\n    if (badge) badge.textContent = \"" + VERSION + "\";\n  }",
    "version badge"
  );
  return html;
}

function rewriteSaveCompat(html, trial) {
  html = replaceOnce(
    html,
    "    if (raw.marks && raw.marks.length) {\n      applyMarksByWords(st.marks, raw.marks, raw.words);\n    }",
    "    if (raw.marks && raw.marks.length) {\n      applyMarksByWords(st.marks, raw.marks, raw.words);\n    }\n    if (st.marks.length !== n) {\n      while (st.marks.length < n) st.marks.push(0);\n      if (st.marks.length > n) st.marks = st.marks.slice(0, n);\n    }",
    "pad restored marks"
  );
  html = replaceOnce(
    html,
    "  function ensureHard(round) {\n    var n = nWords();\n    var r = round === 2 ? 2 : 1;\n    var order = state.hardOrder[r];\n    var seed, i, ok;\n    if (order && order.length === n) {\n      ok = true;\n      for (i = 0; i < n; i++) {\n        if ((order[i] | 0) !== order[i] || order[i] < 0 || order[i] >= n) {\n          ok = false;\n          break;\n        }\n      }\n      if (ok && uniqInts(order, 0, n - 1).length === n) return order;\n    }\n    seed = state.hardSeed[r] >>> 0;\n    if (!seed) {\n      seed = ((Date.now() ^ (r * 2654435761) ^ (n * 97)) >>> 0) || 1;\n      state.hardSeed[r] = seed;\n    }\n    order = shuffle(rangeIds(n), mulberry32(seed));\n    state.hardOrder[r] = order;\n    return order;\n  }",
    "  function hardOrderOk(order, n) {\n    var i;\n    if (!order || order.length !== n) return false;\n    for (i = 0; i < n; i++) {\n      if ((order[i] | 0) !== order[i] || order[i] < 0 || order[i] >= n) return false;\n    }\n    return uniqInts(order, 0, n - 1).length === n;\n  }\n  function extendHardOrder(order, n) {\n    var oldN, i, seen, next;\n    if (!order || !order.length) return null;\n    oldN = order.length;\n    if (!(oldN > 0) || oldN >= n) return null;\n    if (!hardOrderOk(order, oldN)) return null;\n    seen = {};\n    next = order.slice();\n    for (i = 0; i < oldN; i++) seen[order[i] | 0] = 1;\n    for (i = 0; i < n; i++) {\n      if (!seen[i]) next.push(i);\n    }\n    return next.length === n && hardOrderOk(next, n) ? next : null;\n  }\n  function ensureHard(round) {\n    var n = nWords();\n    var r = round === 2 ? 2 : 1;\n    var order = state.hardOrder[r];\n    var seed;\n    if (hardOrderOk(order, n)) return order;\n    order = extendHardOrder(order, n);\n    if (order) {\n      state.hardOrder[r] = order;\n      return order;\n    }\n    seed = state.hardSeed[r] >>> 0;\n    if (!seed) {\n      seed = ((Date.now() ^ (r * 2654435761) ^ (n * 97)) >>> 0) || 1;\n      state.hardSeed[r] = seed;\n    }\n    order = shuffle(rangeIds(n), mulberry32(seed));\n    state.hardOrder[r] = order;\n    return order;\n  }",
    "extend legacy hardOrder"
  );
  if (!trial) {
    html = replaceOnce(
      html,
      "  function syncRoundFromMarks() {\n    if (allReached(2)) state.round = 3;\n    else if (allReached(1)) state.round = 2;\n    else state.round = 1;\n  }",
      "  function legacyReached(mark) {\n    var i;\n    if (state.marks.length <= " + LEGACY_N + ") return allReached(mark);\n    for (i = 0; i < " + LEGACY_N + "; i++) {\n      if ((state.marks[i] | 0) < mark) return false;\n    }\n    return true;\n  }\n  function scienceOutstanding() {\n    var i;\n    if (state.marks.length <= " + LEGACY_N + ") return false;\n    for (i = " + LEGACY_N + "; i < state.marks.length; i++) {\n      if ((state.marks[i] | 0) < 2) return true;\n    }\n    return false;\n  }\n  function keepAppendedRound() {\n    return (state.round | 0) >= 2 && legacyReached(1) && scienceOutstanding();\n  }\n  function syncRoundFromMarks() {\n    if (allReached(2)) state.round = 3;\n    else if (allReached(1)) state.round = 2;\n    else if (keepAppendedRound()) state.round = 2;\n    else state.round = 1;\n  }",
      "keep round2 while science outstanding"
    );
    html = replaceOnce(
      html,
      "    if (repairMarks(state.marks)) state.round = 1;\n    if (state.round < 3) {\n      if (allReached(2)) state.round = 3;\n      else if (allReached(1) && state.round < 2) state.round = 2;\n      else if (!allReached(1) && state.round > 1) state.round = 1;\n    }",
      "    if (repairMarks(state.marks)) state.round = 1;\n    syncRoundFromMarks();",
      "reopen round after appended lessons"
    );
    html = replaceOnce(
      html,
      "      state.marks[id] = target();",
      "      state.marks[id] = Math.min(old + 1, target());",
      "judge increment one star"
    );
  }
  return html;
}

function rewriteAnswerFood(html) {
  html = replaceOnce(
    html,
    "  function foodGain() {\n    var n = aliveCount();\n    return Math.max(1, Math.ceil(n / 12));\n  }",
    "  function foodGain(id) {\n    var n = 0;\n    if (root.AlphaHum && typeof root.AlphaHum.takeAnswerFood === \"function\") {\n      try { n = root.AlphaHum.takeAnswerFood(id) | 0; } catch (eGain) { n = 0; }\n    }\n    return n > 0 ? n : 0;\n  }",
    "blank foodGain"
  );
  html = replaceOnce(
    html,
    "    gain = foodGain();\n    state.food += gain;",
    "    gain = foodGain(id);\n    state.food += gain;",
    "reward consume food"
  );
  html = replaceOnce(
    html,
    "      autoAdopt: false\n    };\n  }\n\n  function shownStat(v) {",
    "      autoAdopt: false\n    };\n  }\n\n  function answerFood(id) {\n    var gain;\n    if (!state) state = load();\n    gain = foodGain(id);\n    if (!(gain > 0)) return 0;\n    state.food += gain;\n    save();\n    return gain;\n  }\n\n  function shownStat(v) {",
    "answer food helper"
  );
  html = replaceOnce(
    html,
    "    win: function (id) { return reward(id); },\n    train: function (id) { return reward(id); },",
    "    win: function (id) { return reward(id); },\n    train: function (id) { return reward(id); },\n    answerFood: function (id) { return answerFood(id); },",
    "care answer food"
  );
  html = replaceOnce(
    html,
    "      <div id=\"missWord\">字</div>\n      <button type=\"button\" id=\"missReplay\" hidden>再睇一次</button>",
    "      <div id=\"missWord\">字</div>\n      <div id=\"missLoot\"></div>\n      <button type=\"button\" id=\"missReplay\" hidden>再睇一次</button>",
    "miss loot"
  );
  html = replaceOnce(
    html,
    "    function onJudge(ok) {\n      var T = window.Trip;\n      var id = encId;\n      var res, care, pet, rareN, cardHtml;\n      var gapNow = !!(T && T.gap);",
    "    function blankFood(id) {\n      var n = 0;\n      if (window.Care && typeof window.Care.answerFood === \"function\") {\n        try { n = window.Care.answerFood(id) | 0; } catch (eFood) { n = 0; }\n      }\n      return n > 0 ? n : 0;\n    }\n    function showMissFood(n) {\n      if ($(\"missLoot\")) $(\"missLoot\").textContent = n > 0 ? (\"食物 +\" + n) : \"\";\n    }\n    function onJudge(ok) {\n      var T = window.Trip;\n      var id = encId;\n      var res, care, pet, rareN, cardHtml;\n      var gapNow = !!(T && T.gap);\n      var foodN = 0;",
    "onJudge food helpers"
  );
  html = replaceOnce(
    html,
    "      judged = true;\n      askPendClear();\n      if (practice || T.round >= 3 || T.done(id) || gapNow) {",
    "      judged = true;\n      askPendClear();\n      if (gapNow || ((practice || T.round >= 3 || T.done(id)) && !ok)) foodN = blankFood(id);\n      if (practice || T.round >= 3 || T.done(id) || gapNow) {",
    "gap practice food lock"
  );
  html = replaceOnce(
    html,
    "              show(\"missMask\");\n              if (missTimer) clearTimeout(missTimer);\n              missTimer = setTimeout(afterMiss, 3000);\n              return;\n            }\n            T.advance();",
    "              showMissFood(foodN);\n              show(\"missMask\");\n              paintHud();\n              if (missTimer) clearTimeout(missTimer);\n              missTimer = setTimeout(afterMiss, 3000);\n              return;\n            }\n            T.advance();",
    "gap miss loot 1"
  );
  html = replaceOnce(
    html,
    "            show(\"missMask\");\n            if (missTimer) clearTimeout(missTimer);\n            missTimer = setTimeout(afterMiss, 3000);\n            return;\n          }\n          pauseOff();\n          busy = false;\n          judged = false;\n          encId = -1;\n          paintHud();\n          refreshIfChanged();\n          return;",
    "            showMissFood(foodN);\n            show(\"missMask\");\n            paintHud();\n            if (missTimer) clearTimeout(missTimer);\n            missTimer = setTimeout(afterMiss, 3000);\n            return;\n          }\n          pauseOff();\n          busy = false;\n          judged = false;\n          encId = -1;\n          if (foodN > 0) toast(\"食物 +\" + foodN);\n          paintHud();\n          refreshIfChanged();\n          return;",
    "gap miss loot 2"
  );
  html = replaceOnce(
    html,
    "          $(\"loot\").textContent = care ? (\"食物 +\" + (care.food | 0) + (care.drop ? \" · \" + care.drop : \"\")) : \"\";\n          $(\"goBtn\").onclick = $(\"winClose\").onclick = function () {",
    "          $(\"loot\").textContent = care ? (\"食物 +\" + (care.food | 0) + (care.drop ? \" · \" + care.drop : \"\")) : \"\";\n          paintHud();\n          $(\"goBtn\").onclick = $(\"winClose\").onclick = function () {",
    "practice win hud"
  );
  html = replaceOnce(
    html,
    "        } else {\n          pauseOff();\n          busy = false;\n          judged = false;\n          encId = -1;\n          paintHud();\n          refreshIfChanged();\n        }\n        return;\n      }\n      res = T.judge(id, !!ok);",
    "        } else {\n          pauseOff();\n          busy = false;\n          judged = false;\n          encId = -1;\n          if (!ok && foodN > 0) toast(\"食物 +\" + foodN);\n          paintHud();\n          refreshIfChanged();\n        }\n        return;\n      }\n      res = T.judge(id, !!ok);",
    "practice miss toast"
  );
  html = replaceOnce(
    html,
    "      if (!ok) {\n        if (window.World && window.World.result) window.World.result(id, false);\n        if (window.AlphaHum && window.AlphaHum.paintMiss) window.AlphaHum.paintMiss(id);\n        else $(\"missWord\").textContent = (window.AlphaHum && window.AlphaHum.fullSentence(window.AlphaHum.questionOf(id))) || wordOf(id);\n        show(\"missMask\");\n        if (missTimer) clearTimeout(missTimer);\n        missTimer = setTimeout(afterMiss, 3000);\n        return;\n      }",
    "      if (!ok) {\n        foodN = blankFood(id);\n        if (window.World && window.World.result) window.World.result(id, false);\n        if (window.AlphaHum && window.AlphaHum.paintMiss) window.AlphaHum.paintMiss(id);\n        else $(\"missWord\").textContent = (window.AlphaHum && window.AlphaHum.fullSentence(window.AlphaHum.questionOf(id))) || wordOf(id);\n        showMissFood(foodN);\n        show(\"missMask\");\n        paintHud();\n        if (missTimer) clearTimeout(missTimer);\n        missTimer = setTimeout(afterMiss, 3000);\n        return;\n      }",
    "ordinary miss food"
  );
  html = replaceOnce(
    html,
    "      showWin(id, (care.newPet ? \"遇見新朋友\" : \"答啱喇\"), care, cardHtml, rareN, canJoinPet(pet));\n      $(\"goBtn\").onclick = function () { finishWin(res, care); };",
    "      showWin(id, (care.newPet ? \"遇見新朋友\" : \"答啱喇\"), care, cardHtml, rareN, canJoinPet(pet));\n      paintHud();\n      $(\"goBtn\").onclick = function () { finishWin(res, care); };",
    "ordinary win hud"
  );
  html = replaceOnce(
    html,
    "      hide(\"missMask\");\n      pauseOff();\n      busy = false;\n      judged = false;\n      encId = -1;\n      if (T && T.round < 3 && T.hold && typeof T.advance === \"function\") T.advance();",
    "      hide(\"missMask\");\n      if ($(\"missLoot\")) $(\"missLoot\").textContent = \"\";\n      pauseOff();\n      busy = false;\n      judged = false;\n      encId = -1;\n      if (T && T.round < 3 && T.hold && typeof T.advance === \"function\") T.advance();",
    "clear miss loot"
  );
  return html;
}

function assertOutput(html, K, trial) {
  mustHave(html, TITLE, "title");
  mustHave(html, "../Alpha_Learn.html", "return link");
  mustHave(html, "href=\"cloze.css" + CACHE + "\"", "cloze.css");
  mustHave(html, "src=\"cloze.js" + CACHE + "\"", "cloze.js");
  mustHave(html, "src=\"questions.js" + CACHE + "\"", "questions.js");
  mustHave(html, "src=\"game.js" + CACHE + "\"", "game.js");
  mustHave(html, VERSION, "version");
  mustHave(html, K.main, "main key");
  mustHave(html, K.care, "care key");
  mustHave(html, K.rare, "rare key");
  mustHave(html, "var PET_IDS = [7, 20, 1, 0, 32, 21, 35];", "pet ids");
  mustHave(html, "var PETS = 399;", "pet limit");
  mustHave(html, "var CLIPS = [];", "clips stripped");
  mustHave(html, "AlphaHum.openQuiz", "cloze integration");
  mustHave(html, "onJudge(!!ok, grades)", "grade blanks to judge");
  mustHave(html, "AlphaHum.takeAnswerFood(id)", "blank food gain");
  mustHave(html, "function answerFood(id)", "food-only helper");
  mustHave(html, "Care.answerFood", "care answer food");
  mustHave(html, "id=\"missLoot\"", "miss food feedback");
  mustHave(html, "function onJudge(ok)", "judge keeps ok");
  mustHave(html, "function showMissFood(n)", "shared miss loot");
  if (html.indexOf("armAnswerFood") >= 0) fail("armAnswerFood leftover");
  if (html.indexOf("setFoodOnly") >= 0) fail("setFoodOnly leftover");
  if (html.indexOf("foodOnlyReward") >= 0) fail("foodOnlyReward leftover");
  if (html.indexOf("rightBlanks") >= 0) fail("rightBlanks leftover");
  if (html.indexOf("function onJudge(ok, grades)") >= 0) fail("onJudge grades leftover");
  if ((html.match(/function onJudge\(/g) || []).length !== 1) fail("duplicate onJudge");
  if ((html.match(/function reward\(id\)/g) || []).length !== 1) fail("duplicate reward");
  mustHave(html, "revealed: keepRevealed === true", "revealed restore");
  mustHave(html, "AlphaHum.paintMiss", "miss highlight");
  mustHave(html, "AlphaCloze", "AlphaCloze marker");
  mustHave(html, "加入隊伍", "join team");
  mustHave(html, "退出隊伍", "leave team");
  mustHave(html, "寵物屋", "pet house");
  mustHave(html, "careParentBtn", "care parent entry");
  mustHave(html, 'parentBtn.id = "careParentBtn"', "care parent gear id");
  if (html.indexOf("__reset37CareObs") >= 0) fail("__reset37CareObs leftover");
  if (html.indexOf("mountCareParent") >= 0) fail("mountCareParent leftover");
  if (html.indexOf("startCareObs") >= 0) fail("startCareObs leftover");
  mustHave(html, "reset37Mask", "parent reuse mask");
  mustHave(html, "reset37Food", "parent food");
  mustHave(html, "reset37Energy", "parent energy");
  if (html.indexOf("邀請同行") >= 0) fail("invite leftover");
  if (html.indexOf("領養／組隊") >= 0) fail("adopt team leftover");
  if (html.indexOf("\"回家\"") >= 0 || html.indexOf(">回家<") >= 0) fail("home leftover");
  if (html.indexOf("屋企") >= 0) fail("house leftover");
  if (html.indexOf("收養") >= 0) fail("adopt leftover");
  if (html.indexOf("\"出隊\"") >= 0 || html.indexOf(">出隊<") >= 0) fail("send-out leftover");
  if (html.indexOf("deadline: deadline") >= 0) fail("deadline integration leftover");
  if (html.indexOf("Date.now() + 7000") >= 0) fail("countdown leftover");
  mustHave(html, "state.trialRetry", "trial retry");
  mustHave(html, "if (locked || !(p.total | 0)) continue;", "active maps");
  mustHave(html, "function eligibleLand(level, step)", "eligible land");
  if (trial) mustHave(html, "試玩 · 撳精靈，心入面諗答案。全部答啱就有卡！", "trial hint");
  else {
    mustHave(html, "撳一隻精靈，答填充題。答啱 5 題就有徽章！", "official hint");
    mustHave(html, officialLessonLabel(0), "lesson 3 label");
    mustHave(html, "id=\"locName\">" + officialLessonLabel(0), "locName lesson once");
    mustHave(html, "id=\"locMeta\">" + HUM_LANDS[0] + " · 第1輪 0/0", "locMeta region");
    mustHave(html, "function extendHardOrder(order, n)", "legacy hardOrder extend");
    mustHave(html, "function keepAppendedRound()", "keep round2 while science outstanding");
    mustHave(html, "syncRoundFromMarks();", "boot uses syncRoundFromMarks");
    mustHave(html, "state.marks[id] = Math.min(old + 1, target());", "judge increment one star");
    mustHave(html, "while (st.marks.length < n) st.marks.push(0);", "pad restored marks");
    mustHave(html, "<title>" + TITLE + "</title>", "document title");
    mustHave(html, "apple-mobile-web-app-title\" content=\"" + TITLE + "\"", "apple title");
    mustHave(html, "((T && T.mode === \"hard\") ? (L[lv] || \"森林\") : (P[lv] || L[lv] || \"森林\"))", "easy locName lesson");
    mustHave(html, "((T && T.mode === \"hard\") ? \"混合挑戰\" : (L[lv] || \"\"))", "easy locMeta region");
    if (html.indexOf("((T && T.mode === \"hard\") ? \"混合挑戰\" : P[lv])") >= 0) fail("easy locMeta still repeats lesson");
    mustHave(html, "alpha-hum-v36", "official main key");
    if (html.indexOf("alpha-hum-demo-") >= 0) fail("demo key leftover on official");
    if (html.indexOf("試玩 · 撳精靈") >= 0) fail("trial hint leftover on official");
    if (html.indexOf("<h2 id=\"missTitle\">試玩再試</h2>") >= 0) fail("trial miss title leftover");
  }
  mustHave(html, "function mergeLegacy38(dst) {\n    return;", "legacy disabled");
  if (html.indexOf("karson-refresh.js") >= 0) fail("karson-refresh leftover");
  if (html.indexOf("Karson_Learn.html") >= 0) fail("Karson return leftover");
  if (html.indexOf("xiaolong-") >= 0) fail("xiaolong leftover");
  if (html.indexOf("var CLIPS = [\"data:audio") >= 0) fail("Karson clips leftover");
  if (html.indexOf("開心 高興 快樂") >= 0) fail("Karson vocab leftover");
  if (html.indexOf("399 張卡") >= 0) fail("399 card copy leftover");
  if (html.indexOf("請讀出嚟") >= 0) fail("reading quiz leftover");
  if (html.indexOf("聽讀音") >= 0) fail("speech button leftover");
  if (html.indexOf("再聽一次") >= 0) fail("replay speech leftover");
  if (html.indexOf("未識讀") >= 0) fail("reading miss leftover");
  if (html.indexOf("已讀啱") >= 0) fail("reading win leftover");
  if (html.indexOf("讀啱") >= 0) fail("reading copy leftover");
  if (trial) {
    mustHave(html, "試玩再試", "trial retry label");
    if (html.indexOf("隔一關再試") >= 0) fail("trial still says N+2 wait");
  } else {
    mustHave(html, "隔一關再試", "official N+2");
    if (html.indexOf("先讀幾個其他字") >= 0) fail("reading gap hint leftover");
    if (html.indexOf("已識嘅字") >= 0) fail("reading practice leftover");
  }
}

function copyFile(name, destDir) {
  const from = path.join(HERE, name);
  if (!fs.existsSync(from)) fail(name + " missing");
  fs.copyFileSync(from, path.join(destDir, name));
}

function parseArgs(argv) {
  const out = { temp: false, outDir: "", questions: "" };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--temp") out.temp = true;
    else if (argv[i] === "--out" && argv[i + 1]) {
      out.outDir = argv[++i];
    } else if (argv[i] === "--questions" && argv[i + 1]) {
      out.questions = argv[++i];
    }
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  const qFile = args.questions ? path.resolve(args.questions) : path.join(HERE, "questions.js");
  const q = loadQuestions(qFile);
  const K = keysFor(q.trial);
  if (!fs.existsSync(SRC)) fail("source missing: " + SRC);
  ["cloze.js", "cloze.css", "game.js"].forEach(function (name) {
    if (!fs.existsSync(path.join(HERE, name))) fail(name + " missing");
  });
  if (!fs.existsSync(qFile)) fail("questions.js missing");

  let html = fs.readFileSync(SRC, "utf8").replace(/\r\n/g, "\n");
  mustHave(html, "讀字冒險", "source title");
  mustHave(html, "xiaolong-v36", "source main key");
  mustHave(html, "function onJudge(ok)", "source onJudge");

  // The independent English encounter system belongs ONLY to Karson; remove the complete marked hooks/scripts before Alpha transforms.
  const englishScripts = /^  <script src="\.\/english-(?:mc\.js|encounter\.js\?v=4\.8)" data-karson-english><\/script>\n/gm;
  const englishHooks = /^[ \t]*\/\* karsonEnglishOnly:start \*\/\n[\s\S]*?^[ \t]*\/\* karsonEnglishOnly:end \*\/\n/gm;
  if ((html.match(englishScripts) || []).length !== 2 || (html.match(englishHooks) || []).length !== 9) fail("Karson English isolation");
  html = html.replace(englishScripts, "").replace(englishHooks, "");
  if (/KarsonEnglishEncounter|data-karson-english|karsonEnglishOnly/.test(html)) fail("Karson English leaked into Alpha");

  html = injectHead(html);
  html = replaceWordsModule(html);
  html = rewriteKeys(html, K);
  html = disableLegacy(html);
  html = rewriteCopy(html, q.trial);
  html = rewriteQuiz(html, q.trial);
  html = rewriteSaveCompat(html, q.trial);
  html = rewriteAnswerFood(html);
  assertOutput(html, K, q.trial);

  const destDir = args.outDir
    ? path.resolve(args.outDir)
    : args.temp
      ? path.join(os.tmpdir(), "alpha-humanities-build")
      : HERE;
  if (args.questions && destDir === HERE) fail("fixture questions cannot write repo index");
  fs.mkdirSync(destDir, { recursive: true });
  fs.writeFileSync(path.join(destDir, "index.html"), html, "utf8");
  fs.copyFileSync(qFile, path.join(destDir, "questions.js"));
  copyFile("game.js", destDir);
  copyFile("cloze.js", destDir);
  copyFile("cloze.css", destDir);
  console.log("wrote " + path.join(destDir, "index.html"));
  console.log("keys " + K.prefix + " trial=" + q.trial + " questions=" + q.list.length);
}

main();
