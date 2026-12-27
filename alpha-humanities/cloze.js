(function (global) {
  "use strict";

  var ROOT_ID = "acloze-root";
  var CSS_ID = "acloze-css";
  var GRADE_RIGHT = "right";
  var GRADE_PARTIAL = "partial";
  var GRADE_WRONG = "wrong";
  var TONE_COUNT = 6;
  var FINISH_GUARD_MS = 420;
  var GRADE_CHOICES = [
    { value: GRADE_RIGHT, label: "正確", icon: "check" },
    { value: GRADE_PARTIAL, label: "部分正確", icon: "partial" },
    { value: GRADE_WRONG, label: "不正確", icon: "wrong" }
  ];

  var session = null;
  var cssTried = false;

  function asText(v) {
    if (v == null) return "";
    return String(v);
  }

  function toneClass(index) {
    return "acloze-tone-" + ((index % TONE_COUNT) + 1);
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

  function scienceLessonTitle(id) {
    var m = /^s(1|3|4|5|6)-/.exec(asText(id));
    if (!m) return "";
    return "科學第" + m[1] + "課";
  }

  function topicContainsAnswer(topic, answers) {
    var heading = asText(topic);
    var i;
    var ans;
    if (!heading || !Array.isArray(answers)) return false;
    for (i = 0; i < answers.length; i += 1) {
      ans = asText(answers[i]);
      if (ans && heading.indexOf(ans) !== -1) return true;
    }
    return false;
  }

  function dialogTitle(question) {
    var lesson;
    if (!question) return "人文科填充";
    lesson = scienceLessonTitle(question.id);
    if (lesson && topicContainsAnswer(question.topic, question.answers)) return lesson;
    return question.topic || "人文科填充";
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

  function iconSvg(kind) {
    var svg = svgEl("svg");
    var path = svgEl("path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "acloze-ico");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2.6");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    if (kind === "check") {
      path.setAttribute("d", "M5 12.5l4.2 4.2L19 7.5");
    } else if (kind === "partial") {
      path.setAttribute("d", "M9.2 9.1a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.3 1-1.3 1.9v.4");
      path.setAttribute("stroke-width", "2.4");
      svg.appendChild(path);
      path = svgEl("circle");
      path.setAttribute("cx", "12");
      path.setAttribute("cy", "17.4");
      path.setAttribute("r", "1.15");
      path.setAttribute("fill", "currentColor");
      path.setAttribute("stroke", "none");
      svg.appendChild(path);
      return svg;
    } else {
      path.setAttribute("d", "M7 7l10 10M17 7L7 17");
    }
    svg.appendChild(path);
    return svg;
  }

  function measureTextPx(text, font) {
    var canvas;
    var ctx;
    var w;
    try {
      canvas = measureTextPx.canvas || (measureTextPx.canvas = document.createElement("canvas"));
      ctx = canvas.getContext && canvas.getContext("2d");
      if (ctx) {
        ctx.font = font || "700 24px sans-serif";
        w = ctx.measureText(String(text || "")).width;
        if (w > 0) return Math.ceil(w);
      }
    } catch (e) {}
    return Math.ceil(String(text || "").length * 18);
  }

  function computedFont(node, fallback) {
    var cs;
    try {
      if (node && global.getComputedStyle) {
        cs = global.getComputedStyle(node);
        if (cs && cs.fontSize) {
          return (cs.fontWeight || "700") + " " + cs.fontSize + " " + (cs.fontFamily || "sans-serif");
        }
      }
    } catch (e) {}
    return fallback;
  }

  function reservedSlotPx(answer, font) {
    var textW = measureTextPx(answer, font);
    return Math.max(72, textW + 52);
  }

  function applyReservedWidths() {
    var answers;
    var font;
    var i;
    var px;
    var slots;
    var ph;
    if (!session) return;
    answers = session.question.answers;
    font = computedFont(session.sentence, "700 24px sans-serif");
    session.slotPx = [];
    for (i = 0; i < answers.length; i += 1) {
      px = reservedSlotPx(answers[i], font);
      session.slotPx.push(px);
      slots = session.root.querySelectorAll('[data-slot="' + i + '"]');
      for (var s = 0; s < slots.length; s += 1) {
        slots[s].style.minWidth = px + "px";
        slots[s].style.width = px + "px";
      }
      ph = session.rateRows[i] && session.rateRows[i].querySelector(".acloze-rate-ph");
      if (ph) {
        ph.style.minWidth = Math.max(48, px - 28) + "px";
        ph.style.minHeight = "1.35em";
      }
    }
  }

  function lockDialogBox(force) {
    var box;
    var w;
    var h;
    if (!session || !session.dialog) return;
    if (force) {
      session.lockedBox = null;
      if (session.root) session.root.removeAttribute("data-locked");
    }
    if (session.lockedBox) {
      session.dialog.style.width = session.lockedBox.w + "px";
      session.dialog.style.height = session.lockedBox.h + "px";
      session.dialog.style.maxHeight = session.lockedBox.h + "px";
      return;
    }
    session.dialog.style.width = "";
    session.dialog.style.height = "";
    session.dialog.style.maxHeight = "";
    box = session.dialog.getBoundingClientRect();
    w = Math.round(box.width);
    h = Math.round(box.height);
    if (!(w > 0 && h > 0)) return;
    session.lockedBox = { w: w, h: h };
    session.dialog.style.width = w + "px";
    session.dialog.style.height = h + "px";
    session.dialog.style.maxHeight = h + "px";
    if (session.root) session.root.setAttribute("data-locked", "1");
  }

  function onViewportChange() {
    if (!session) return;
    applyReservedWidths();
    lockDialogBox(true);
  }

  function scheduleLayout() {
    var run = function () {
      applyReservedWidths();
      lockDialogBox(false);
    };
    if (global.requestAnimationFrame) {
      global.requestAnimationFrame(function () {
        global.requestAnimationFrame(run);
      });
    } else {
      setTimeout(run, 0);
    }
  }

  function blankChip(index) {
    var slot = el("span", "acloze-slot " + toneClass(index));
    var chip = el("button", "acloze-blank");
    var n = el("span", "acloze-blank-num", String(index + 1));
    slot.setAttribute("data-slot", String(index));
    chip.type = "button";
    chip.setAttribute("data-blank", String(index));
    chip.setAttribute("aria-label", "第" + (index + 1) + "個空格，撳一下顯示全部答案");
    chip.appendChild(n);
    chip.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      revealAnswers(true);
    });
    slot.appendChild(chip);
    return slot;
  }

  function answerMark(index, answer) {
    var slot = el("span", "acloze-slot " + toneClass(index));
    var mark = el("mark", "acloze-answer");
    var n = el("span", "acloze-answer-num", String(index + 1));
    var t = el("span", "acloze-answer-text", answer);
    slot.setAttribute("data-slot", String(index));
    mark.appendChild(n);
    mark.appendChild(t);
    slot.appendChild(mark);
    return slot;
  }

  function renderSentence(reveal) {
    var wrap = session.sentence;
    var parts = session.question.parts;
    var answers = session.question.answers;
    var i;
    wrap.textContent = "";
    wrap.setAttribute("aria-label", reveal ? "完整句子" : "填充句子，答案未顯示");
    for (i = 0; i < parts.length; i += 1) {
      if (parts[i]) wrap.appendChild(document.createTextNode(parts[i]));
      if (i < answers.length) {
        wrap.appendChild(reveal ? answerMark(i, answers[i]) : blankChip(i));
      }
    }
    applyReservedWidths();
  }

  function allRated() {
    var i;
    if (!session) return false;
    for (i = 0; i < session.grades.length; i += 1) {
      if (!session.grades[i]) return false;
    }
    return session.grades.length > 0;
  }

  function setGradeEnabled(on) {
    var i;
    var buttons;
    var b;
    if (!session) return;
    for (i = 0; i < session.rateRows.length; i += 1) {
      buttons = session.rateRows[i].querySelectorAll(".acloze-rate-btn");
      for (b = 0; b < buttons.length; b += 1) {
        buttons[b].disabled = !on;
        buttons[b].setAttribute("aria-disabled", on ? "false" : "true");
      }
      if (on) session.rateRows[i].classList.remove("is-wait");
      else session.rateRows[i].classList.add("is-wait");
    }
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
    if (session.needHint) {
      session.needHint.textContent = allRated() ? "評完喇。" : "逐格評完就自動完成。";
    }
    if (allRated()) finishSoon();
  }

  function paintRateAnswers(reveal) {
    var i;
    var row;
    var ans;
    var ph;
    if (!session) return;
    for (i = 0; i < session.rateRows.length; i += 1) {
      row = session.rateRows[i];
      ans = row.querySelector(".acloze-rate-answer");
      ph = row.querySelector(".acloze-rate-ph");
      if (!ans) continue;
      if (reveal) {
        ans.textContent = session.question.answers[i];
        ans.removeAttribute("aria-hidden");
        if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
      } else {
        ans.textContent = "";
        ans.setAttribute("aria-hidden", "true");
        if (!ph) {
          ph = el("span", "acloze-rate-ph");
          ph.setAttribute("aria-hidden", "true");
          ans.appendChild(ph);
        }
      }
    }
  }

  function buildRateList() {
    var list = session.rateList;
    var answers = session.question.answers;
    var i;
    var j;
    var row;
    var head;
    var chip;
    var ans;
    var group;
    var btn;
    var choice;
    list.textContent = "";
    session.rateRows = [];
    for (i = 0; i < answers.length; i += 1) {
      row = el("div", "acloze-rate-row is-wait " + toneClass(i));
      row.setAttribute("data-rate-row", String(i));
      head = el("div", "acloze-rate-head");
      chip = el("span", "acloze-rate-chip", String(i + 1));
      chip.setAttribute("aria-hidden", "true");
      head.appendChild(chip);
      head.appendChild(el("span", "acloze-rate-label", "空格 " + (i + 1)));
      ans = el("span", "acloze-rate-answer");
      ans.setAttribute("data-rate-answer", String(i));
      head.appendChild(ans);
      group = el("div", "acloze-rate-group");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "空格 " + (i + 1) + " 評分");
      for (j = 0; j < GRADE_CHOICES.length; j += 1) {
        choice = GRADE_CHOICES[j];
        btn = el("button", "acloze-rate-btn acloze-rate-" + choice.value);
        btn.type = "button";
        btn.setAttribute("data-grade", choice.value);
        btn.setAttribute("data-blank", String(i));
        btn.setAttribute("aria-pressed", "false");
        btn.setAttribute("aria-label", "空格 " + (i + 1) + "：" + choice.label);
        btn.title = choice.label;
        btn.appendChild(iconSvg(choice.icon));
        btn.addEventListener(
          "click",
          (function (idx, val) {
            return function (ev) {
              ev.preventDefault();
              ev.stopPropagation();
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
    paintRateAnswers(false);
    setGradeEnabled(false);
  }

  function trialPrefix() {
    return global.AlphaDeck && global.AlphaDeck.trial ? "試玩 · " : "";
  }

  function revealAnswers(fromUser) {
    var firstBtn;
    if (!session || session.phase !== "recall" || session.graded) return;
    session.phase = "grade";
    if (session.root) session.root.setAttribute("data-phase", "grade");
    if (session.kicker) session.kicker.textContent = trialPrefix() + "對照答案";
    if (session.hint) session.hint.textContent = "對住答案，逐格自己評。全部剔先當啱。";
    if (session.needHint) session.needHint.textContent = "逐格評完就自動完成。";
    if (session.revealBtn) {
      session.revealBtn.disabled = true;
      session.revealBtn.setAttribute("aria-disabled", "true");
      session.revealBtn.setAttribute("aria-label", "答案已顯示");
    }
    renderSentence(true);
    paintRateAnswers(true);
    setGradeEnabled(true);
    lockDialogBox(false);
    if (session.live) session.live.textContent = "答案已經顯示。請為每個空格評分。";
    if (fromUser && typeof session.onReveal === "function") {
      try {
        session.onReveal();
      } catch (e) {}
    }
    firstBtn = session.rateList && session.rateList.querySelector(".acloze-rate-btn:not([disabled])");
    if (firstBtn && firstBtn.focus) {
      try {
        firstBtn.focus();
      } catch (e2) {}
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

  function swallowEvent(ev) {
    if (!ev) return;
    ev.preventDefault();
    ev.stopPropagation();
  }

  function armFinishShield() {
    var shield;
    if (!session || !session.root) return;
    session.root.classList.add("acloze-finishing");
    shield = session.shield;
    if (!shield) {
      shield = el("div", "acloze-shield");
      shield.setAttribute("aria-hidden", "true");
      session.root.appendChild(shield);
      session.shield = shield;
    }
    shield.hidden = false;
    ["click", "pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"].forEach(function (name) {
      shield.addEventListener(name, swallowEvent, true);
    });
  }

  function teardown() {
    var prev = session && session.prevFocus;
    if (session && session.finishTid) {
      clearTimeout(session.finishTid);
      session.finishTid = 0;
    }
    document.removeEventListener("keydown", onKeydown, true);
    global.removeEventListener("resize", onViewportChange);
    global.removeEventListener("orientationchange", onViewportChange);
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

  function finishSoon() {
    var token;
    if (!session || session.phase !== "grade" || session.graded) return;
    if (!allRated()) return;
    session.graded = true;
    token = session.token;
    setGradeEnabled(false);
    if (session.revealBtn) session.revealBtn.disabled = true;
    armFinishShield();
    session.finishTid = setTimeout(function () {
      var grades;
      var allCorrect;
      var cb;
      var i;
      if (!session || session.token !== token) return;
      grades = session.grades.slice();
      allCorrect = true;
      for (i = 0; i < grades.length; i += 1) {
        if (grades[i] !== GRADE_RIGHT) allCorrect = false;
      }
      cb = session.onGrade;
      teardown();
      if (typeof cb === "function") cb(allCorrect, grades);
    }, FINISH_GUARD_MS);
  }

  function buildLegend() {
    var box = el("div", "acloze-legend");
    var i;
    var item;
    var choice;
    box.setAttribute("aria-label", "評分圖例");
    for (i = 0; i < GRADE_CHOICES.length; i += 1) {
      choice = GRADE_CHOICES[i];
      item = el("span", "acloze-legend-item acloze-legend-" + choice.value);
      item.appendChild(iconSvg(choice.icon));
      item.appendChild(el("span", "acloze-legend-text", choice.label));
      box.appendChild(item);
    }
    return box;
  }

  function buildShell(question) {
    var root = el("div", "acloze-root");
    var backdrop = el("div", "acloze-backdrop");
    var dialog = el("div", "acloze-dialog");
    var head = el("div", "acloze-head");
    var titles = el("div", "acloze-titles");
    var kicker = el("p", "acloze-kicker", trialPrefix() + "心入面諗答案");
    var title = el("h2", "acloze-title", dialogTitle(question));
    var hint = el("p", "acloze-hint", "諗好每格。撳「顯示答案」或者空格，先至對答案。");
    var revealBtn = el("button", "acloze-reveal", "顯示答案");
    var body = el("div", "acloze-body");
    var sentence = el("p", "acloze-sentence");
    var ratePanel = el("div", "acloze-rate-panel");
    var legend = buildLegend();
    var rateTitle = el("h3", "acloze-rate-title", "逐個空格評分");
    var rateList = el("div", "acloze-rate-list");
    var footer = el("div", "acloze-foot");
    var needHint = el("p", "acloze-need", "睇完答案先可以評分。");
    var live = el("div", "acloze-live");

    root.id = ROOT_ID;
    root.setAttribute("lang", "zh-HK");
    root.setAttribute("data-phase", "recall");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "acloze-title");
    dialog.setAttribute("aria-describedby", "acloze-hint");
    dialog.tabIndex = -1;
    title.id = "acloze-title";
    hint.id = "acloze-hint";
    sentence.setAttribute("aria-live", "off");
    revealBtn.type = "button";
    revealBtn.setAttribute("aria-label", "顯示答案");
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    backdrop.setAttribute("aria-hidden", "true");

    titles.appendChild(kicker);
    titles.appendChild(title);
    titles.appendChild(hint);
    head.appendChild(titles);
    head.appendChild(revealBtn);
    ratePanel.appendChild(legend);
    ratePanel.appendChild(rateTitle);
    ratePanel.appendChild(rateList);
    body.appendChild(sentence);
    body.appendChild(ratePanel);
    footer.appendChild(needHint);
    dialog.appendChild(head);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    dialog.appendChild(live);
    root.appendChild(backdrop);
    root.appendChild(dialog);

    revealBtn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      revealAnswers(true);
    });
    backdrop.addEventListener("click", swallowEvent);
    backdrop.addEventListener("touchmove", function (ev) {
      ev.preventDefault();
    }, { passive: false });

    return {
      root: root,
      dialog: dialog,
      kicker: kicker,
      hint: hint,
      revealBtn: revealBtn,
      sentence: sentence,
      ratePanel: ratePanel,
      rateList: rateList,
      footer: footer,
      needHint: needHint,
      live: live
    };
  }

  function open(opts) {
    var options = opts && typeof opts === "object" ? opts : {};
    var question = normalizeQuestion(options.question);
    var ui;
    var token;
    var startRevealed;
    if (!question) return false;
    if (session && !session.graded) return false;

    ensureCss();
    if (session) teardown();

    ui = buildShell(question);
    token = (session && session.token ? session.token : 0) + 1;
    startRevealed = options.revealed === true;
    session = {
      token: token,
      phase: "recall",
      graded: false,
      question: question,
      answers: question.answers.slice(),
      onGrade: options.onGrade,
      onReveal: options.onReveal,
      grades: question.answers.map(function () {
        return "";
      }),
      rateRows: [],
      slotPx: [],
      finishTid: 0,
      shield: null,
      prevFocus: document.activeElement,
      root: ui.root,
      dialog: ui.dialog,
      kicker: ui.kicker,
      hint: ui.hint,
      revealBtn: ui.revealBtn,
      sentence: ui.sentence,
      ratePanel: ui.ratePanel,
      rateList: ui.rateList,
      footer: ui.footer,
      needHint: ui.needHint,
      live: ui.live
    };

    document.body.appendChild(ui.root);
    lockPage(true);
    setBackgroundInert(true);
    document.addEventListener("keydown", onKeydown, true);
    global.addEventListener("resize", onViewportChange);
    global.addEventListener("orientationchange", onViewportChange);
    renderSentence(false);
    buildRateList();
    if (answersLeaked()) {
      renderSentence(false);
      paintRateAnswers(false);
    }
    scheduleLayout();

    try {
      ui.dialog.focus();
    } catch (e) {}

    if (startRevealed) revealAnswers(false);
    return true;
  }

  global.AlphaCloze = {
    open: open
  };
})(typeof window !== "undefined" ? window : this);
