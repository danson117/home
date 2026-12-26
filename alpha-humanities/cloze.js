(function (global) {
  "use strict";

  var CLOCK_MS = 7000;
  var RING_R = 30;
  var RING_C = 2 * Math.PI * RING_R;
  var ROOT_ID = "acloze-root";
  var CSS_ID = "acloze-css";
  var GRADE_RIGHT = "right";
  var GRADE_PARTIAL = "partial";
  var GRADE_WRONG = "wrong";
  var GRADE_CHOICES = [
    { value: GRADE_RIGHT, label: "正確" },
    { value: GRADE_PARTIAL, label: "部分正確" },
    { value: GRADE_WRONG, label: "不正確" }
  ];

  var session = null;
  var cssTried = false;

  function nowMs() {
    return Date.now();
  }

  function isFiniteNumber(n) {
    return typeof n === "number" && isFinite(n);
  }

  function asText(v) {
    if (v == null) return "";
    return String(v);
  }

  function reduceMotion() {
    try {
      return !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) {
      return false;
    }
  }

  function scriptCssHref() {
    var scripts;
    var i;
    var src;
    var cur = document.currentScript;
    if (cur && cur.src) {
      src = String(cur.src);
      return src.replace(/cloze\.js(\?.*)?$/i, "cloze.css$1");
    }
    scripts = document.getElementsByTagName("script");
    for (i = scripts.length - 1; i >= 0; i -= 1) {
      src = scripts[i] && scripts[i].src ? String(scripts[i].src) : "";
      if (/cloze\.js(\?.*)?$/i.test(src)) {
        return src.replace(/cloze\.js(\?.*)?$/i, "cloze.css$1");
      }
    }
    return "alpha-humanities/cloze.css";
  }

  function ensureCss() {
    var link;
    if (cssTried) return;
    cssTried = true;
    if (document.getElementById(CSS_ID)) return;
    if (document.querySelector && document.querySelector('link[href*="cloze.css"]')) return;
    link = document.createElement("link");
    link.id = CSS_ID;
    link.rel = "stylesheet";
    link.href = scriptCssHref();
    (document.head || document.documentElement).appendChild(link);
  }

  function normalizeQuestion(raw) {
    var q = raw && typeof raw === "object" ? raw : null;
    var parts;
    var answers;
    var i;
    if (!q) return null;
    if (!Array.isArray(q.parts) || !Array.isArray(q.answers)) return null;
    answers = q.answers.map(asText);
    parts = q.parts.map(asText);
    if (answers.length < 1) return null;
    if (parts.length !== answers.length + 1) return null;
    for (i = 0; i < answers.length; i += 1) {
      if (!answers[i]) return null;
    }
    return {
      id: asText(q.id),
      topic: asText(q.topic),
      parts: parts,
      answers: answers
    };
  }

  function remainingMs() {
    if (!session) return 0;
    return Math.max(0, session.deadline - nowMs());
  }

  function stopClockLoop() {
    if (!session) return;
    if (session.raf) {
      if (global.cancelAnimationFrame) global.cancelAnimationFrame(session.raf);
      session.raf = 0;
    }
    if (session.tid) {
      clearTimeout(session.tid);
      session.tid = 0;
    }
  }

  function paintClock() {
    var left;
    var sec;
    var frac;
    var hot;
    if (!session || !session.clockBox) return;
    left = remainingMs();
    sec = left > 0 ? Math.max(1, Math.ceil(left / 1000)) : 0;
    frac = CLOCK_MS > 0 ? Math.min(1, left / CLOCK_MS) : 0;
    hot = left > 0 && left <= 2000;
    session.clockBox.hidden = session.phase !== "recall";
    if (hot) session.clockBox.classList.add("acloze-clock-hot");
    else session.clockBox.classList.remove("acloze-clock-hot");
    if (session.clockNum && sec !== session.shownSec) {
      session.clockNum.textContent = String(sec || 0);
      session.shownSec = sec;
    }
    session.clockBox.setAttribute(
      "aria-label",
      session.phase === "recall" ? "仲有 " + (sec || 0) + " 秒" : "作答時間已完"
    );
    if (session.clockRing) {
      if (reduceMotion()) {
        session.clockRing.style.strokeDashoffset = String(RING_C * (1 - (sec || 0) / 7));
      } else {
        session.clockRing.style.strokeDashoffset = String(RING_C * (1 - frac));
      }
    }
  }

  function expireClock(token) {
    if (!session || token !== session.token) return;
    if (session.phase !== "recall") return;
    if (remainingMs() > 0) return;
    revealAnswers();
  }

  function armClock(token) {
    var left;
    stopClockLoop();
    if (!session || token !== session.token || session.phase !== "recall") return;
    left = remainingMs();
    paintClock();
    if (left <= 0) {
      expireClock(token);
      return;
    }
    session.tid = setTimeout(function () {
      expireClock(token);
    }, left);
    if (global.requestAnimationFrame) {
      session.raf = global.requestAnimationFrame(function tick() {
        if (!session || token !== session.token) return;
        session.raf = 0;
        paintClock();
        if (remainingMs() <= 0) {
          expireClock(token);
          return;
        }
        session.raf = global.requestAnimationFrame(tick);
      });
    }
  }

  function onResume() {
    if (!session || session.graded) return;
    if (session.phase === "recall") {
      if (remainingMs() <= 0) expireClock(session.token);
      else armClock(session.token);
    }
  }

  function bindResume() {
    document.addEventListener("visibilitychange", onResume);
    global.addEventListener("pageshow", onResume);
    global.addEventListener("focus", onResume);
    global.addEventListener("resume", onResume);
  }

  function unbindResume() {
    document.removeEventListener("visibilitychange", onResume);
    global.removeEventListener("pageshow", onResume);
    global.removeEventListener("focus", onResume);
    global.removeEventListener("resume", onResume);
  }

  function lockPage(on) {
    var rootEl = document.documentElement;
    var body = document.body;
    if (rootEl && rootEl.classList) {
      if (on) rootEl.classList.add("acloze-lock");
      else rootEl.classList.remove("acloze-lock");
    }
    if (body && body.classList) {
      if (on) body.classList.add("acloze-lock");
      else body.classList.remove("acloze-lock");
    }
  }

  function setBackgroundInert(on) {
    var kids;
    var i;
    var node;
    if (!document.body) return;
    kids = document.body.children;
    for (i = 0; i < kids.length; i += 1) {
      node = kids[i];
      if (!node || node.id === ROOT_ID) continue;
      if (on) {
        if (node.getAttribute("data-acloze-inert") == null) {
          node.setAttribute("data-acloze-inert", node.hasAttribute("inert") ? "1" : "0");
        }
        node.setAttribute("inert", "");
        if (node.getAttribute("aria-hidden") == null) {
          node.setAttribute("data-acloze-aria", "none");
          node.setAttribute("aria-hidden", "true");
        } else if (!node.hasAttribute("data-acloze-aria")) {
          node.setAttribute("data-acloze-aria", node.getAttribute("aria-hidden"));
          node.setAttribute("aria-hidden", "true");
        }
      } else if (node.hasAttribute("data-acloze-inert")) {
        if (node.getAttribute("data-acloze-inert") === "0") node.removeAttribute("inert");
        node.removeAttribute("data-acloze-inert");
        if (node.getAttribute("data-acloze-aria") === "none") node.removeAttribute("aria-hidden");
        else if (node.hasAttribute("data-acloze-aria")) {
          node.setAttribute("aria-hidden", node.getAttribute("data-acloze-aria"));
        }
        node.removeAttribute("data-acloze-aria");
      }
    }
  }

  function isShown(node) {
    var n = node;
    while (n && n !== document.body) {
      if (n.hidden) return false;
      if (n.getAttribute && n.getAttribute("aria-hidden") === "true") return false;
      n = n.parentNode;
    }
    return true;
  }

  function focusables(root) {
    var list;
    var out = [];
    var i;
    var node;
    if (!root || !root.querySelectorAll) return out;
    list = root.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    for (i = 0; i < list.length; i += 1) {
      node = list[i];
      if (!isShown(node)) continue;
      out.push(node);
    }
    return out;
  }

  function onKeydown(ev) {
    var items;
    var first;
    var last;
    var active;
    if (!session || !session.root) return;
    if (ev.key === "Escape" || ev.key === "Esc") {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    if (ev.key !== "Tab") return;
    items = focusables(session.root);
    if (!items.length) {
      ev.preventDefault();
      session.dialog.focus();
      return;
    }
    first = items[0];
    last = items[items.length - 1];
    active = document.activeElement;
    if (ev.shiftKey) {
      if (active === first || !session.root.contains(active)) {
        ev.preventDefault();
        last.focus();
      }
    } else if (active === last || !session.root.contains(active)) {
      ev.preventDefault();
      first.focus();
    }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function svgEl(tag) {
    return document.createElementNS("http://www.w3.org/2000/svg", tag);
  }

  function buildClock() {
    var box = el("div", "acloze-clock");
    var svg = svgEl("svg");
    var track = svgEl("circle");
    var ring = svgEl("circle");
    var num = el("span", "acloze-clock-num", "7");
    box.setAttribute("role", "timer");
    box.setAttribute("aria-live", "off");
    box.setAttribute("aria-atomic", "true");
    svg.setAttribute("viewBox", "0 0 72 72");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    track.setAttribute("class", "acloze-clock-track");
    track.setAttribute("cx", "36");
    track.setAttribute("cy", "36");
    track.setAttribute("r", String(RING_R));
    ring.setAttribute("class", "acloze-clock-ring");
    ring.setAttribute("cx", "36");
    ring.setAttribute("cy", "36");
    ring.setAttribute("r", String(RING_R));
    ring.style.strokeDasharray = String(RING_C);
    ring.style.strokeDashoffset = "0";
    svg.appendChild(track);
    svg.appendChild(ring);
    box.appendChild(svg);
    box.appendChild(num);
    return { box: box, ring: ring, num: num };
  }

  function blankChip(index) {
    var chip = el("span", "acloze-blank");
    var n = el("span", "acloze-blank-num", String(index + 1));
    chip.setAttribute("role", "img");
    chip.setAttribute("aria-label", "第" + (index + 1) + "個空格");
    chip.appendChild(n);
    return chip;
  }

  function answerMark(index, answer) {
    var mark = el("mark", "acloze-answer");
    var n = el("span", "acloze-answer-num", String(index + 1));
    var t = el("span", "acloze-answer-text", answer);
    mark.appendChild(n);
    mark.appendChild(t);
    return mark;
  }

  function renderSentence(reveal) {
    var wrap = session.sentence;
    var parts = session.question.parts;
    var answers = session.question.answers;
    var i;
    wrap.textContent = "";
    wrap.setAttribute("aria-label", reveal ? "完整句子" : "填充句子");
    for (i = 0; i < parts.length; i += 1) {
      if (parts[i]) wrap.appendChild(document.createTextNode(parts[i]));
      if (i < answers.length) {
        wrap.appendChild(reveal ? answerMark(i, answers[i]) : blankChip(i));
      }
    }
  }

  function allRated() {
    var i;
    if (!session) return false;
    for (i = 0; i < session.grades.length; i += 1) {
      if (!session.grades[i]) return false;
    }
    return session.grades.length > 0;
  }

  function syncConfirm() {
    var ready = allRated();
    if (!session || !session.confirmBtn) return;
    session.confirmBtn.disabled = !ready || session.graded;
    session.confirmBtn.setAttribute("aria-disabled", session.confirmBtn.disabled ? "true" : "false");
    if (session.needHint) session.needHint.hidden = ready;
  }

  function setGrade(index, value) {
    var row;
    var buttons;
    var i;
    var btn;
    if (!session || session.phase !== "grade" || session.graded) return;
    if (index < 0 || index >= session.grades.length) return;
    if (value !== GRADE_RIGHT && value !== GRADE_PARTIAL && value !== GRADE_WRONG) return;
    session.grades[index] = value;
    row = session.rateRows[index];
    if (row) {
      buttons = row.querySelectorAll(".acloze-rate-btn");
      for (i = 0; i < buttons.length; i += 1) {
        btn = buttons[i];
        if (btn.getAttribute("data-grade") === value) {
          btn.classList.add("is-on");
          btn.setAttribute("aria-pressed", "true");
        } else {
          btn.classList.remove("is-on");
          btn.setAttribute("aria-pressed", "false");
        }
      }
    }
    syncConfirm();
  }

  function buildRateList() {
    var list = session.rateList;
    var answers = session.question.answers;
    var i;
    var j;
    var row;
    var head;
    var ans;
    var group;
    var btn;
    var choice;
    list.textContent = "";
    session.rateRows = [];
    for (i = 0; i < answers.length; i += 1) {
      row = el("div", "acloze-rate-row");
      head = el("div", "acloze-rate-head");
      head.appendChild(el("span", "acloze-rate-label", "空格 " + (i + 1)));
      ans = el("span", "acloze-rate-answer", answers[i]);
      head.appendChild(ans);
      group = el("div", "acloze-rate-group");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "空格 " + (i + 1) + " 評分");
      for (j = 0; j < GRADE_CHOICES.length; j += 1) {
        choice = GRADE_CHOICES[j];
        btn = el("button", "acloze-rate-btn acloze-rate-" + choice.value, choice.label);
        btn.type = "button";
        btn.setAttribute("data-grade", choice.value);
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener(
          "click",
          (function (idx, val) {
            return function () {
              setGrade(idx, val);
            };
          })(i, choice.value)
        );
        group.appendChild(btn);
      }
      row.appendChild(head);
      row.appendChild(group);
      list.appendChild(row);
      session.rateRows.push(row);
    }
  }

  function revealAnswers() {
    var firstBtn;
    if (!session || session.phase !== "recall") return;
    session.phase = "grade";
    stopClockLoop();
    paintClock();
    if (session.clockBox) session.clockBox.hidden = true;
    if (session.kicker) session.kicker.textContent = (global.AlphaDeck && global.AlphaDeck.trial) ? "試玩 · 對照答案" : "對照答案";
    if (session.hint) session.hint.textContent = "每個空格自己評分，可以改選。全部空格都係「正確」先當答啱。";
    renderSentence(true);
    buildRateList();
    if (session.ratePanel) session.ratePanel.hidden = false;
    if (session.footer) session.footer.hidden = false;
    syncConfirm();
    if (session.live) session.live.textContent = "時間到，答案已經顯示。請為每個空格評分。";
    firstBtn = session.rateList && session.rateList.querySelector(".acloze-rate-btn");
    if (firstBtn && firstBtn.focus) {
      try {
        firstBtn.focus();
      } catch (e) {}
    } else if (session.dialog) {
      session.dialog.focus();
    }
  }

  function collectDomText(node) {
    var bits = [];
    function walk(n) {
      var i;
      var attrs;
      var a;
      if (!n) return;
      if (n.nodeType === 3) {
        bits.push(n.nodeValue || "");
        return;
      }
      if (n.nodeType !== 1) return;
      attrs = n.attributes;
      if (attrs) {
        for (i = 0; i < attrs.length; i += 1) {
          a = attrs[i];
          if (a && a.value) bits.push(a.value);
        }
      }
      if (n.getAttribute) {
        ["aria-label", "aria-valuetext", "title", "alt", "placeholder"].forEach(function (name) {
          var v = n.getAttribute(name);
          if (v) bits.push(v);
        });
      }
      for (i = 0; i < n.childNodes.length; i += 1) walk(n.childNodes[i]);
    }
    walk(node);
    return bits.join("\n");
  }

  function answersLeaked() {
    var hay;
    var i;
    var ans;
    if (!session || !session.root || session.phase !== "recall") return false;
    hay = collectDomText(session.root);
    for (i = 0; i < session.question.answers.length; i += 1) {
      ans = session.question.answers[i];
      if (ans && hay.indexOf(ans) !== -1) return true;
    }
    return false;
  }

  function teardown() {
    var prev = session && session.prevFocus;
    stopClockLoop();
    unbindResume();
    document.removeEventListener("keydown", onKeydown, true);
    setBackgroundInert(false);
    lockPage(false);
    if (session && session.root && session.root.parentNode) {
      session.root.parentNode.removeChild(session.root);
    }
    session = null;
    if (prev && prev.focus) {
      try {
        prev.focus();
      } catch (e) {}
    }
  }

  function submitGrades() {
    var grades;
    var allCorrect;
    var cb;
    var i;
    if (!session || session.phase !== "grade" || session.graded) return;
    if (!allRated()) return;
    session.graded = true;
    grades = session.grades.slice();
    allCorrect = true;
    for (i = 0; i < grades.length; i += 1) {
      if (grades[i] !== GRADE_RIGHT) allCorrect = false;
    }
    cb = session.onGrade;
    syncConfirm();
    teardown();
    if (typeof cb === "function") cb(allCorrect, grades);
  }

  function buildShell(question) {
    var root = el("div", "acloze-root");
    var backdrop = el("div", "acloze-backdrop");
    var dialog = el("div", "acloze-dialog");
    var head = el("div", "acloze-head");
    var titles = el("div", "acloze-titles");
    var trial = !!(global.AlphaDeck && global.AlphaDeck.trial);
    var kicker = el("p", "acloze-kicker", trial ? "試玩 · 心入面諗答案" : "心入面諗答案");
    var title = el("h2", "acloze-title", question.topic || "人文科填充");
    var hint = el("p", "acloze-hint", "諗吓每格填咩。7 秒後睇答案，再逐格評分。");
    var clock = buildClock();
    var body = el("div", "acloze-body");
    var sentence = el("p", "acloze-sentence");
    var ratePanel = el("div", "acloze-rate-panel");
    var rateTitle = el("h3", "acloze-rate-title", "逐個空格評分");
    var rateList = el("div", "acloze-rate-list");
    var footer = el("div", "acloze-foot");
    var needHint = el("p", "acloze-need", "每個空格都要評分。");
    var confirmBtn = el("button", "acloze-confirm", "確認評分");
    var live = el("div", "acloze-live");

    root.id = ROOT_ID;
    root.setAttribute("lang", "zh-HK");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "acloze-title");
    dialog.setAttribute("aria-describedby", "acloze-hint");
    dialog.tabIndex = -1;
    title.id = "acloze-title";
    hint.id = "acloze-hint";
    sentence.setAttribute("aria-live", "off");
    ratePanel.hidden = true;
    footer.hidden = true;
    confirmBtn.type = "button";
    confirmBtn.disabled = true;
    confirmBtn.setAttribute("aria-disabled", "true");
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    backdrop.setAttribute("aria-hidden", "true");

    titles.appendChild(kicker);
    titles.appendChild(title);
    titles.appendChild(hint);
    head.appendChild(titles);
    head.appendChild(clock.box);
    ratePanel.appendChild(rateTitle);
    ratePanel.appendChild(rateList);
    body.appendChild(sentence);
    body.appendChild(ratePanel);
    footer.appendChild(needHint);
    footer.appendChild(confirmBtn);
    dialog.appendChild(head);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    dialog.appendChild(live);
    root.appendChild(backdrop);
    root.appendChild(dialog);

    confirmBtn.addEventListener("click", submitGrades);
    backdrop.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    });
    backdrop.addEventListener("touchmove", function (ev) {
      ev.preventDefault();
    }, { passive: false });

    return {
      root: root,
      dialog: dialog,
      kicker: kicker,
      hint: hint,
      clockBox: clock.box,
      clockRing: clock.ring,
      clockNum: clock.num,
      sentence: sentence,
      ratePanel: ratePanel,
      rateList: rateList,
      footer: footer,
      needHint: needHint,
      confirmBtn: confirmBtn,
      live: live
    };
  }

  function open(opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var question = normalizeQuestion(options.question);
    var deadline = options.deadline;
    var ui;
    var token;
    if (!question) return false;
    if (!isFiniteNumber(deadline)) deadline = nowMs() + CLOCK_MS;
    if (session && !session.graded) return false;

    ensureCss();
    if (session) teardown();

    ui = buildShell(question);
    token = 1;
    session = {
      token: token,
      phase: "recall",
      graded: false,
      question: question,
      answers: question.answers.slice(),
      deadline: deadline,
      onGrade: options.onGrade,
      grades: question.answers.map(function () {
        return "";
      }),
      rateRows: [],
      shownSec: -1,
      raf: 0,
      tid: 0,
      prevFocus: document.activeElement,
      root: ui.root,
      dialog: ui.dialog,
      kicker: ui.kicker,
      hint: ui.hint,
      clockBox: ui.clockBox,
      clockRing: ui.clockRing,
      clockNum: ui.clockNum,
      sentence: ui.sentence,
      ratePanel: ui.ratePanel,
      rateList: ui.rateList,
      footer: ui.footer,
      needHint: ui.needHint,
      confirmBtn: ui.confirmBtn,
      live: ui.live
    };

    document.body.appendChild(ui.root);
    lockPage(true);
    setBackgroundInert(true);
    document.addEventListener("keydown", onKeydown, true);
    bindResume();
    renderSentence(false);
    if (answersLeaked()) {
      renderSentence(false);
    }

    try {
      ui.dialog.focus();
    } catch (e) {}

    if (nowMs() >= deadline) {
      revealAnswers();
    } else {
      paintClock();
      armClock(token);
    }
    return true;
  }

  global.AlphaCloze = {
    open: open
  };
})(typeof window !== "undefined" ? window : this);
