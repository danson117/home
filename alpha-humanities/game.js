/* Alpha 人文科：填充題整合。地圖、兩輪、獎勵、寵物沿用原遊戲。 */
(function (root) {
  "use strict";

  var CLOCK_MS = 7000;
  var LAND_FOREST = 0;
  var LAND_SNOW = 4;
  var NLV = 11;

  function questions() {
    var q = root.AlphaQuestions;
    return q && q.length ? q : [];
  }

  function deck() {
    return root.AlphaDeck && typeof root.AlphaDeck === "object" ? root.AlphaDeck : { trial: true, label: "試玩" };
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
    var i;
    for (i = 0; i < NLV; i++) lands[i] = "";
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
    var i, q, topics, t, rec;
    list = list || questions();
    for (i = 0; i < list.length; i++) {
      q = list[i];
      if (!validQuestion(q)) continue;
      topics = [];
      for (t = 0; t < NLV; t++) {
        if (lands[t] && lands[t] === String(q.topic) && topics.indexOf(t) < 0) topics.push(t);
      }
      if (!topics.length) topics = [LAND_FOREST];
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

  function allRight(allCorrect, grades) {
    var i;
    if (!allCorrect) return false;
    if (!grades || !grades.length) return false;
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

  function pendValid(p) {
    var T = root.Trip;
    var id, due;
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
    due = +p.deadline;
    if (!isFinite(due) || !(due > 0)) return false;
    if (due > Date.now() + CLOCK_MS + 1500) return false;
    return !!questionOf(id);
  }

  var quizOpen = false;
  var gradedOnce = false;

  function openQuiz(opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var id = options.id | 0;
    var q = questionOf(id);
    var deadline = +options.deadline;
    var T = root.Trip;
    if (!q) return false;
    if (!root.AlphaCloze || typeof root.AlphaCloze.open !== "function") return false;
    if (!(deadline > 0)) deadline = Date.now() + CLOCK_MS;
    quizOpen = true;
    gradedOnce = false;
    if (T && !(options.practice && !T.gap)) {
      pendSave({
        id: id,
        deadline: deadline,
        wave: T.wave | 0,
        level: T.level | 0,
        mode: T.mode === "hard" ? "hard" : "easy",
        round: T.round | 0,
        batch: batchKey(T),
        gap: !!T.gap
      });
    }
    return !!root.AlphaCloze.open({
      question: {
        id: String(q.id),
        topic: String(q.topic || ""),
        title: String(q.title || ""),
        parts: q.parts.slice(),
        answers: q.answers.slice()
      },
      deadline: deadline,
      onGrade: function (allCorrect, grades) {
        var ok;
        if (gradedOnce) return;
        gradedOnce = true;
        quizOpen = false;
        pendClear();
        ok = allRight(allCorrect, grades);
        if (typeof options.onGrade === "function") options.onGrade(ok, grades || []);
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
    if (typeof openFn === "function") openFn(p.id | 0, !!p.gap, +p.deadline);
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
    CLOCK_MS: CLOCK_MS,
    questions: questions,
    validQuestion: validQuestion,
    topicList: topicList,
    landTopics: landTopics,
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
    landHasItems: landHasItems,
    firstOpenLand: firstOpenLand,
    trialRetryNeeded: trialRetryNeeded,
    ensureOpenLand: ensureOpenLand,
    paintTrial: paintTrial,
    hideWordUi: hideWordUi,
    quizOpen: function () { return quizOpen; }
  };

  root.say = function () {};
  root.stopWord = function () {};

  if (root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", function () {
        hideWordUi();
        paintTrial();
      });
    } else {
      hideWordUi();
    }
  }
})(typeof window !== "undefined" ? window : this);
