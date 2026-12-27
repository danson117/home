/* Alpha 人文科及科學：填充題整合。地圖、兩輪、獎勵、寵物沿用原遊戲。 */
(function (root) {
  "use strict";

  var LAND_FOREST = 0;
  var LAND_SNOW = 4;
  var NLV = 11;
  var LEGACY_N = 86;
  var OFFICIAL_LESSONS = [
    { land: 0, lesson: 3, topic: "天天好心情", sci: false },
    { land: 1, lesson: 4, topic: "人際關係", sci: false },
    { land: 2, lesson: 5, topic: "遇到危機時", sci: false },
    { land: 3, lesson: 8, topic: "香港的經濟發展", sci: false },
    { land: 4, lesson: 9, topic: "不同行業的發展", sci: false },
    { land: 5, lesson: 1, topic: "青春期的轉變", sci: true },
    { land: 6, lesson: 3, topic: "呼吸系統和消化系統", sci: true },
    { land: 7, lesson: 4, topic: "微生物放大鏡", sci: true },
    { land: 8, lesson: 5, topic: "抗生素的應用", sci: true },
    { land: 9, lesson: 6, topic: "空氣的特性", sci: true }
  ];
  var FILL_STYLE_ID = "alpha-fill-css";
  var TONE_COUNT = 6;
  var DEFAULT_FILL = [
    { bg: "#c8f1f4", ink: "#0c5f68" },
    { bg: "#e9ddff", ink: "#5b21b6" },
    { bg: "#dbe7ff", ink: "#1e40af" },
    { bg: "#fcddec", ink: "#9d174d" },
    { bg: "#ffe4c4", ink: "#9a3412" },
    { bg: "#c9f5e1", ink: "#065f46" }
  ];
  var fillTones = DEFAULT_FILL.map(function (t) {
    return { bg: t.bg, ink: t.ink };
  });
  var cssTried = false;

  function questions() {
    var q = root.AlphaQuestions;
    return q && q.length ? q : [];
  }

  function deck() {
    return root.AlphaDeck && typeof root.AlphaDeck === "object" ? root.AlphaDeck : { trial: true, label: "試玩" };
  }

  function officialDeck() {
    var d = deck();
    return !d.trial && String(d.id || "") === "p5-hum";
  }

  function lessonLabel(spec) {
    if (spec && spec.sci) return "科學第" + spec.lesson + "課 " + spec.topic;
    return "第" + spec.lesson + "課 " + spec.topic;
  }

  function officialSpecOfTopic(topic) {
    var i;
    topic = String(topic || "");
    for (i = 0; i < OFFICIAL_LESSONS.length; i++) {
      if (OFFICIAL_LESSONS[i].topic === topic) return OFFICIAL_LESSONS[i];
    }
    return null;
  }

  function officialLandOfTopic(topic) {
    var spec = officialSpecOfTopic(topic);
    return spec ? spec.land : -1;
  }

  function officialIdPrefix(spec) {
    if (!spec) return "";
    return (spec.sci ? "s" : "l") + spec.lesson + "-";
  }

  function officialQuestionOk(q) {
    var spec;
    if (!validQuestion(q)) return false;
    spec = officialSpecOfTopic(q.topic);
    if (!spec) return false;
    return String(q.id).indexOf(officialIdPrefix(spec)) === 0;
  }

  function keyPrefix() {
    return deck().trial ? "alpha-hum-demo-" : "alpha-hum-";
  }

  function pendingKey() {
    return keyPrefix() + "ask";
  }

  function validQuestion(q) {
    var i;
    if (!q || typeof q !== "object") return false;
    if (!q.id || !q.topic || !q.title) return false;
    if (!Array.isArray(q.parts) || !Array.isArray(q.answers)) return false;
    if (q.answers.length < 1) return false;
    if (q.parts.length !== q.answers.length + 1) return false;
    for (i = 0; i < q.answers.length; i++) {
      if (!String(q.answers[i] || "")) return false;
    }
    return true;
  }

  function topicList(list) {
    var out = [];
    var seen = {};
    var i, t;
    list = list || questions();
    for (i = 0; i < list.length; i++) {
      if (!validQuestion(list[i])) continue;
      t = String(list[i].topic);
      if (seen[t]) continue;
      seen[t] = 1;
      out.push(t);
    }
    return out;
  }

  function landTopics(list) {
    var topics = topicList(list);
    var lands = [];
    var i, spec;
    for (i = 0; i < NLV; i++) lands[i] = "";
    if (officialDeck()) {
      for (i = 0; i < OFFICIAL_LESSONS.length; i++) {
        spec = OFFICIAL_LESSONS[i];
        lands[spec.land] = lessonLabel(spec);
      }
      return lands;
    }
    for (i = 0; i < topics.length && i < NLV; i++) lands[i] = topics[i];
    if (deck().trial && topics.length === 1) {
      lands[LAND_FOREST] = topics[0];
      lands[LAND_SNOW] = topics[0];
    }
    return lands;
  }

  function buildWords(list) {
    var lands = landTopics(list);
    var words = [];
    var i, q, topics, t, rec, land;
    list = list || questions();
    for (i = 0; i < list.length; i++) {
      q = list[i];
      if (officialDeck()) {
        if (!validQuestion(q) || officialLandOfTopic(q.topic) < 0) continue;
      } else if (!validQuestion(q)) continue;
      topics = [];
      if (officialDeck()) {
        land = officialLandOfTopic(q.topic);
        if (land < 0) continue;
        topics = [land];
      } else {
        for (t = 0; t < NLV; t++) {
          if (lands[t] && lands[t] === String(q.topic) && topics.indexOf(t) < 0) topics.push(t);
        }
        if (!topics.length) topics = [LAND_FOREST];
      }
      rec = {
        id: words.length,
        word: String(q.title),
        title: String(q.title),
        topic: String(q.topic),
        qid: String(q.id),
        topics: topics,
        pet: words.length % 7,
        parts: q.parts.slice(),
        answers: q.answers.slice()
      };
      words.push(rec);
    }
    return words;
  }

  function questionOf(id) {
    var w = root.WORDS && root.WORDS[id];
    var list = questions();
    var i;
    if (w && w.qid) {
      for (i = 0; i < list.length; i++) {
        if (String(list[i].id) === String(w.qid) && validQuestion(list[i])) return list[i];
      }
    }
    if (w && validQuestion(w)) {
      return {
        id: w.qid || w.id,
        topic: w.topic,
        title: w.title || w.word,
        parts: w.parts,
        answers: w.answers
      };
    }
    return null;
  }

  function titleOf(id) {
    var q = questionOf(id);
    if (q && q.title) return String(q.title);
    var w = root.WORDS && root.WORDS[id];
    return w && w.word ? String(w.word) : "";
  }

  function fullSentence(q) {
    var bits = [];
    var i;
    if (!q) return "";
    for (i = 0; i < q.answers.length; i++) {
      bits.push(String(q.parts[i] || ""));
      bits.push(String(q.answers[i] || ""));
    }
    bits.push(String(q.parts[q.answers.length] || ""));
    return bits.join("");
  }

  function toneIndex(i) {
    return (i % TONE_COUNT) + 1;
  }

  function allRight(allCorrect, grades, need) {
    var i;
    var want;
    if (!allCorrect) return false;
    if (!grades || !grades.length) return false;
    want = need == null ? grades.length : (need | 0);
    if (!(want > 0) || grades.length !== want) return false;
    for (i = 0; i < grades.length; i++) {
      if (grades[i] !== "right") return false;
    }
    return true;
  }

  function sessionStore() {
    try { return root.sessionStorage || null; } catch (e) { return null; }
  }

  function pendClear() {
    var s = sessionStore();
    if (!s) return;
    try { s.removeItem(pendingKey()); } catch (e) {}
  }

  function pendSave(rec) {
    var s = sessionStore();
    if (!s || !rec) return;
    try { s.setItem(pendingKey(), JSON.stringify(rec)); } catch (e) {}
  }

  function pendRead() {
    var s = sessionStore();
    var raw, obj;
    if (!s) return null;
    try { raw = s.getItem(pendingKey()); } catch (e) { return null; }
    if (!raw) return null;
    try { obj = JSON.parse(raw); } catch (e2) { pendClear(); return null; }
    return obj;
  }

  function batchKey(T) {
    return (T && T.batch ? T.batch : []).join(".");
  }

  function pendingRevealed(p) {
    return !!(p && p.revealed === true);
  }

  function pendRecord(id, revealed) {
    var T = root.Trip;
    if (!T) return null;
    return {
      id: id | 0,
      revealed: !!revealed,
      wave: T.wave | 0,
      level: T.level | 0,
      mode: T.mode === "hard" ? "hard" : "easy",
      round: T.round | 0,
      batch: batchKey(T),
      gap: !!T.gap
    };
  }

  function pendValid(p) {
    var T = root.Trip;
    var id;
    if (!p || !T) return false;
    id = p.id | 0;
    if (id < 0) return false;
    if ((p.wave | 0) !== (T.wave | 0)) return false;
    if ((p.level | 0) !== (T.level | 0)) return false;
    if ((p.mode === "hard" ? "hard" : "easy") !== (T.mode === "hard" ? "hard" : "easy")) return false;
    if ((p.round | 0) !== (T.round | 0)) return false;
    if (String(p.batch || "") !== batchKey(T)) return false;
    if ((T.batch || []).indexOf(id) < 0) return false;
    if (!!p.gap !== !!T.gap) return false;
    if (typeof T.done === "function" && T.done(id) && !T.gap && (T.round | 0) < 3) return false;
    return !!questionOf(id);
  }

  function fillCssText() {
    var i;
    var n;
    var lines = [
      "#missMask #missWord .alpha-fill,",
      "#winMask #winWord .alpha-fill {",
      "  display: inline;",
      "  margin: 0 0.08em;",
      "  padding: 0.04em 0.28em 0.06em;",
      "  border-radius: 10px;",
      "  font-weight: 800;",
      "  box-decoration-break: clone;",
      "  -webkit-box-decoration-break: clone;",
      "}"
    ];
    for (i = 0; i < TONE_COUNT; i++) {
      n = i + 1;
      lines.push(
        "#missMask #missWord .alpha-fill-" + n + ",",
        "#winMask #winWord .alpha-fill-" + n + " {",
        "  background: var(--alpha-fill-" + n + ", " + fillTones[i].bg + ");",
        "  color: var(--alpha-fill-" + n + "-ink, " + fillTones[i].ink + ");",
        "}"
      );
    }
    return lines.join("\n");
  }

  function applyFillVars() {
    var doc = root.document;
    var el;
    var i;
    var n;
    if (!doc || !doc.documentElement || !doc.documentElement.style) return;
    el = doc.documentElement;
    for (i = 0; i < TONE_COUNT; i++) {
      n = i + 1;
      el.style.setProperty("--alpha-fill-" + n, fillTones[i].bg);
      el.style.setProperty("--alpha-fill-" + n + "-ink", fillTones[i].ink);
    }
  }

  function parseClozeFillCss(css) {
    var text = String(css || "");
    var bgRe = /#acloze-root \.acloze-tone-(\d+) \.acloze-answer \{ background: ([^;]+); \}/g;
    var inkRe = /#acloze-root \.acloze-tone-(\d+) \{ color: ([^;]+); \}/g;
    var m;
    var n;
    var next = fillTones.map(function (t) {
      return { bg: t.bg, ink: t.ink };
    });
    while ((m = bgRe.exec(text))) {
      n = m[1] | 0;
      if (n >= 1 && n <= TONE_COUNT) next[n - 1].bg = String(m[2] || "").trim() || next[n - 1].bg;
    }
    while ((m = inkRe.exec(text))) {
      n = m[1] | 0;
      if (n >= 1 && n <= TONE_COUNT) next[n - 1].ink = String(m[2] || "").trim() || next[n - 1].ink;
    }
    fillTones = next;
    applyFillVars();
    return fillTones;
  }

  function clozeCssHref() {
    var doc = root.document;
    var scripts;
    var i;
    var src;
    var link;
    if (!doc) return "cloze.css";
    link = doc.querySelector && doc.querySelector('link[href*="cloze.css"]');
    if (link && link.href) return String(link.getAttribute("href") || link.href);
    scripts = doc.getElementsByTagName("script");
    for (i = scripts.length - 1; i >= 0; i--) {
      src = scripts[i] && scripts[i].src ? String(scripts[i].src) : "";
      if (/game\.js(\?.*)?$/i.test(src)) return src.replace(/game\.js(\?.*)?$/i, "cloze.css$1");
    }
    return "cloze.css";
  }

  function ensureFillCss() {
    var doc = root.document;
    var style;
    if (!doc) return;
    applyFillVars();
    style = doc.getElementById(FILL_STYLE_ID);
    if (!style) {
      style = doc.createElement("style");
      style.id = FILL_STYLE_ID;
      (doc.head || doc.documentElement).appendChild(style);
    }
    style.textContent = fillCssText();
    if (cssTried) return;
    cssTried = true;
    if (typeof root.fetch !== "function") return;
    root.fetch(clozeCssHref()).then(function (res) {
      return res && res.ok ? res.text() : "";
    }).then(function (css) {
      if (css) parseClozeFillCss(css);
      style = doc.getElementById(FILL_STYLE_ID);
      if (style) style.textContent = fillCssText();
    }).catch(function () {});
  }

  function paintSentence(el, idOrQ) {
    var doc = root.document;
    var q = idOrQ && typeof idOrQ === "object" ? idOrQ : questionOf(idOrQ);
    var i;
    var span;
    var n;
    if (!el) return false;
    if (!q || !validQuestion(q)) {
      el.textContent = q ? fullSentence(q) : "";
      return false;
    }
    ensureFillCss();
    el.textContent = "";
    if (!doc) {
      el.textContent = fullSentence(q);
      return false;
    }
    for (i = 0; i < q.answers.length; i++) {
      if (q.parts[i]) el.appendChild(doc.createTextNode(String(q.parts[i])));
      n = toneIndex(i);
      span = doc.createElement("span");
      span.className = "alpha-fill alpha-fill-" + n;
      span.setAttribute("data-blank", String(i + 1));
      span.textContent = String(q.answers[i] || "");
      el.appendChild(span);
    }
    if (q.parts[q.answers.length]) {
      el.appendChild(doc.createTextNode(String(q.parts[q.answers.length])));
    }
    return true;
  }

  function paintMiss(id) {
    var doc = root.document;
    var el;
    var q;
    if (!doc) return false;
    el = doc.getElementById("missWord");
    q = questionOf(id);
    if (paintSentence(el, q || id)) return true;
    if (el) el.textContent = titleOf(id);
    return false;
  }

  function paintWin(id) {
    var doc = root.document;
    var el;
    if (!doc) return false;
    el = doc.getElementById("winWord");
    if (!el) return false;
    return paintSentence(el, id);
  }

  var quizOpen = false;
  var gradedOnce = false;
  var pendingAnswerFood = null;

  function validGradeToken(g) {
    return g === "right" || g === "partial" || g === "wrong";
  }

  function countRightBlanks(grades, need) {
    var i;
    var n = 0;
    need = need | 0;
    if (!grades || !(need > 0) || grades.length !== need) return 0;
    for (i = 0; i < need; i++) {
      if (!validGradeToken(grades[i])) return 0;
      if (grades[i] === "right") n += 1;
    }
    return n;
  }

  function takeAnswerFood(id) {
    var n = 0;
    if (pendingAnswerFood && (pendingAnswerFood.id | 0) === (id | 0)) {
      n = pendingAnswerFood.count | 0;
      pendingAnswerFood = null;
    }
    return n > 0 ? n : 0;
  }

  function openQuiz(opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var id = options.id | 0;
    var q = questionOf(id);
    var T = root.Trip;
    var revealed = options.revealed === true;
    var persist = !!(T && !(options.practice && !T.gap));
    if (!q) return false;
    if (!root.AlphaCloze || typeof root.AlphaCloze.open !== "function") return false;
    quizOpen = true;
    gradedOnce = false;
    if (persist) pendSave(pendRecord(id, revealed));
    return !!root.AlphaCloze.open({
      question: {
        id: String(q.id),
        topic: String(q.topic || ""),
        title: String(q.title || ""),
        parts: q.parts.slice(),
        answers: q.answers.slice()
      },
      revealed: revealed,
      onReveal: function () {
        var cur;
        if (!persist) return;
        cur = pendRead();
        if (!cur || (cur.id | 0) !== id) cur = pendRecord(id, true);
        else cur.revealed = true;
        pendSave(cur);
      },
      onGrade: function (allCorrect, grades) {
        var ok;
        var list = grades || [];
        if (gradedOnce) return;
        gradedOnce = true;
        quizOpen = false;
        pendClear();
        ok = allRight(allCorrect, list, q.answers.length);
        pendingAnswerFood = { id: id, count: countRightBlanks(list, q.answers.length) };
        try {
          if (typeof options.onGrade === "function") options.onGrade(ok, list);
        } finally {
          pendingAnswerFood = null;
        }
      }
    });
  }

  function restorePending(openFn) {
    var p = pendRead();
    if (!p) return false;
    if (!pendValid(p)) {
      pendClear();
      return false;
    }
    if (typeof openFn === "function") openFn(p.id | 0, !!p.gap, pendingRevealed(p));
    return true;
  }

  function landHasItems(lv) {
    var T = root.Trip;
    var p;
    lv = lv | 0;
    if (lv < 0 || lv >= NLV) return false;
    if (!T || typeof T.progress !== "function") return false;
    p = T.progress(lv);
    return !!(p && (p.total | 0) > 0);
  }

  function firstOpenLand() {
    var i;
    for (i = 0; i < NLV; i++) {
      if (landHasItems(i)) return i;
    }
    return 0;
  }

  function trialRetryNeeded() {
    return !!(deck().trial && root.Trip && root.Trip.trialRetry);
  }

  function ensureOpenLand() {
    var T = root.Trip;
    if (!T || typeof T.move !== "function") return;
    if (landHasItems(T.level)) return;
    T.move(firstOpenLand());
  }

  function paintTrial() {
    var meta = root.document && root.document.getElementById("locMeta");
    var missTitle = root.document && root.document.getElementById("missTitle");
    var label = deck().trial ? (deck().label || "試玩") : "";
    var retry = deck().trial && trialRetryNeeded();
    if (missTitle && deck().trial) missTitle.textContent = "試玩再試";
    if (!meta || !label) return;
    if (retry) label = "試玩再試";
    meta.textContent = String(meta.textContent || "").replace(/^(試玩再試|試玩) · /, "");
    if (String(meta.textContent || "").indexOf(label) < 0) {
      meta.textContent = label + " · " + meta.textContent;
    }
  }

  function hideWordUi() {
    var ids = ["sayBtn", "replayBtn", "missReplay", "askMask"];
    var i, el;
    if (!root.document) return;
    for (i = 0; i < ids.length; i++) {
      el = root.document.getElementById(ids[i]);
      if (!el) continue;
      if (ids[i] === "askMask") {
        el.classList.remove("show");
        el.setAttribute("hidden", "");
        el.style.display = "none";
      } else {
        el.hidden = true;
        el.style.display = "none";
      }
    }
  }

  root.AlphaHum = {
    questions: questions,
    validQuestion: validQuestion,
    topicList: topicList,
    landTopics: landTopics,
    officialLessons: function () { return OFFICIAL_LESSONS.slice(); },
    officialDeck: officialDeck,
    officialQuestionOk: officialQuestionOk,
    officialIdPrefix: officialIdPrefix,
    legacyCount: function () { return LEGACY_N; },
    buildWords: buildWords,
    questionOf: questionOf,
    titleOf: titleOf,
    fullSentence: fullSentence,
    allRight: allRight,
    pendingKey: pendingKey,
    keyPrefix: keyPrefix,
    openQuiz: openQuiz,
    restorePending: restorePending,
    pendClear: pendClear,
    pendingRevealed: pendingRevealed,
    landHasItems: landHasItems,
    firstOpenLand: firstOpenLand,
    trialRetryNeeded: trialRetryNeeded,
    ensureOpenLand: ensureOpenLand,
    paintTrial: paintTrial,
    hideWordUi: hideWordUi,
    paintSentence: paintSentence,
    paintMiss: paintMiss,
    paintWin: paintWin,
    parseClozeFillCss: parseClozeFillCss,
    fillTones: function () { return fillTones.slice(); },
    quizOpen: function () { return quizOpen; },
    takeAnswerFood: takeAnswerFood
  };

  root.say = function () {};
  root.stopWord = function () {};

  if (root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", function () {
        hideWordUi();
        paintTrial();
        ensureFillCss();
      });
    } else {
      hideWordUi();
      ensureFillCss();
    }
  }
})(typeof window !== "undefined" ? window : this);
