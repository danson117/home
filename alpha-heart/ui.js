/* Alpha Heart UI + playback for Spelling Assistant. Engine lives on the owning hub. */
(function (global) {
  "use strict";

  var REAL_RATES = { 0.75: 0.75, 1: 1, 1.0: 1, 1.25: 1.25 };
  var MAX_CHUNK = 200;
  var installed = false;
  var setupState = "checking";
  var setupProgress = 0;
  var playGen = 0;
  var prefetchToken = 0;
  var player = null;
  var currentUrl = null;
  var memory = Object.create(null);
  var unlocked = false;
  var originals = {};
  var subscribed = false;

  function ownerWindow() {
    try {
      if (global.parent && global.parent !== global) return global.parent;
    } catch (e) {}
    return global;
  }

  function heartEngine() {
    var owner = ownerWindow();
    try {
      if (owner && owner.AlphaHeart) return owner.AlphaHeart;
    } catch (e) {}
    return global.AlphaHeart || null;
  }

  function heartSetup() {
    var owner = ownerWindow();
    try {
      if (owner && owner.HeartSetup) return owner.HeartSetup;
    } catch (e) {}
    return global.HeartSetup || null;
  }

  function hooks() {
    return global.AlphaSpellingHooks || null;
  }

  function $(id) {
    return document.getElementById(id);
  }

  function setStatus(text) {
    var el = $("heartStatus");
    if (el) el.textContent = text || "";
  }

  function setSpellStatus(text) {
    var h = hooks();
    if (h && h.els && h.els.status) h.els.status.textContent = text;
  }

  function persistExtras() {
    var h = hooks();
    if (!h) return;
    try {
      var raw = localStorage.getItem(h.SPELLING_KEY);
      var data = raw ? JSON.parse(raw) : {};
      data.voiceEngine = "heart";
      data.heartSpeed = realRate(h.state.speed);
      data.heartSpeedPicked = true;
      data.voiceEnginePicked = true;
      data.isWBW = h.state.isWBW;
      data.speed = h.state.speed;
      data.readPunctuation = h.state.readPunctuation;
      localStorage.setItem(h.SPELLING_KEY, JSON.stringify(data));
    } catch (e2) {}
  }

  function persist() {
    var h = hooks();
    if (!h) return;
    try {
      if (originals.saveSpellingProgress) originals.saveSpellingProgress();
      else h.saveSpellingProgress();
    } catch (e) {}
    persistExtras();
  }

  function realRate(val) {
    var n = Number(val);
    if (n === 0.75) return 0.75;
    if (n === 1.25) return 1.25;
    if (n === 1 || n === 1.0) return 1;
    if (n === 0.5) return 0.75;
    return 1;
  }

  function loadSavedExtras() {
    var h = hooks();
    if (!h) return;
    var saved = null;
    try {
      saved = h.loadSpellingProgress();
    } catch (e) {}
    h.state.voiceEngine = "heart";
    h.state.voiceEnginePicked = true;
    if (!saved) {
      h.state.speed = 1;
      return;
    }
    if (saved.speed === 0.75 || saved.speed === 1 || saved.speed === 1.0 || saved.speed === 1.25) {
      h.state.speed = realRate(saved.speed);
    } else if (saved.heartSpeed === 0.75 || saved.heartSpeed === 1 || saved.heartSpeed === 1.25) {
      h.state.speed = realRate(saved.heartSpeed);
    } else {
      h.state.speed = 1;
    }
  }

  function encodeWav(samples, sampleRate) {
    var n = samples.length;
    var buffer = new ArrayBuffer(44 + n * 2);
    var view = new DataView(buffer);
    function writeStr(off, s) {
      for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    }
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + n * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, n * 2, true);
    var o = 44;
    for (var i = 0; i < n; i++, o += 2) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  function protectDecimals(text) {
    var held = [];
    var out = String(text).replace(/\d+\.\d+/g, function (m) {
      held.push(m);
      return "\u0000D" + (held.length - 1) + "\u0000";
    });
    return { text: out, held: held };
  }

  function restoreDecimals(text, held) {
    return String(text).replace(/\u0000D(\d+)\u0000/g, function (_, i) {
      return held[Number(i)] || "";
    });
  }

  function expandPunctuation(text, readPunc) {
    var pack = protectDecimals(text);
    var t = pack.text;
    t = t.replace(/[\u2018\u2019]/g, "'");
    if (readPunc) {
      t = t
        .replace(/[\u201C\u201D\u201E\u00AB\u00BB"]/g, " quotation marks ")
        .replace(/,/g, " comma ")
        .replace(/\./g, " full stop ")
        .replace(/\?/g, " question mark ")
        .replace(/!/g, " exclamation mark ")
        .replace(/:/g, " colon ")
        .replace(/;/g, " semicolon ");
    }
    t = restoreDecimals(t, pack.held);
    return t.replace(/\s+/g, " ").trim();
  }

  function stripListNumber(line) {
    return String(line || "").replace(/^\d+[\.\)\s]+/, "").trim();
  }

  function looksNumbered(line) {
    return /^\d+[\.\)\s]/.test(String(line || "").trim());
  }

  function parseItems(raw) {
    var text = String(raw || "");
    var lines = text.split("\n");
    var nonempty = [];
    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (trimmed) nonempty.push(trimmed);
    }
    var numbered = nonempty.filter(looksNumbered);
    var items = [];
    var mode = "paragraph";
    if (numbered.length > 0 && numbered.length === nonempty.length) {
      mode = "numbered";
      for (var n = 0; n < numbered.length; n++) {
        items.push({
          original: numbered[n],
          clean: stripListNumber(numbered[n]),
          numbered: true,
        });
      }
    } else if (numbered.length > 0) {
      mode = "numbered";
      for (var m = 0; m < nonempty.length; m++) {
        var line = nonempty[m];
        items.push({
          original: line,
          clean: looksNumbered(line) ? stripListNumber(line) : line,
          numbered: looksNumbered(line),
        });
      }
    } else {
      var paras = text.split(/\n\s*\n/);
      for (var p = 0; p < paras.length; p++) {
        var para = paras[p].replace(/\s+/g, " ").trim();
        if (para) items.push({ original: para, clean: para, numbered: false });
      }
      if (!items.length && nonempty.length) {
        var whole = nonempty.join(" ").replace(/\s+/g, " ").trim();
        if (whole) items.push({ original: whole, clean: whole, numbered: false });
      }
    }
    var first = items[0] ? items[0].clean : "";
    var langMode = /[\u4e00-\u9fa5]/.test(first) ? "zh" : "en";
    return { items: items, mode: mode, langMode: langMode };
  }

  function splitChunks(text, maxLen) {
    var max = maxLen || MAX_CHUNK;
    var src = String(text || "").replace(/\s+/g, " ").trim();
    if (!src) return [];
    if (src.length <= max) return [src];
    var chunks = [];
    var rest = src;
    while (rest.length > max) {
      var windowText = rest.slice(0, max);
      var cut = -1;
      var marks = [". ", "? ", "! ", "; ", ": ", ", ", " "];
      for (var i = 0; i < marks.length; i++) {
        var idx = windowText.lastIndexOf(marks[i]);
        if (idx >= Math.floor(max * 0.4)) {
          cut = idx + marks[i].length;
          break;
        }
      }
      if (cut < 1) cut = max;
      var piece = rest.slice(0, cut).trim();
      if (piece) chunks.push(piece);
      rest = rest.slice(cut).trim();
    }
    if (rest) chunks.push(rest);
    return chunks;
  }

  function buildSpeakText(item, index, opts) {
    var readPunc = !!opts.readPunctuation;
    var isWBW = !!opts.isWBW;
    var numbered = !!item.numbered;
    var body = expandPunctuation(item.clean, readPunc);
    if (isWBW) {
      var words = body.split(" ").filter(Boolean);
      var wbw = words.join(". ");
      if (numbered) return ("Number " + (index + 1) + ". " + wbw).trim();
      return wbw;
    }
    if (numbered) return ("Number " + (index + 1) + ". " + body).trim();
    return body;
  }

  function heartPlaybackRate(speed) {
    return realRate(speed);
  }

  function ensurePlayer() {
    if (player) return player;
    player = new Audio();
    player.preload = "auto";
    player.preservesPitch = true;
    try {
      player.webkitPreservesPitch = true;
    } catch (e) {}
    return player;
  }

  function unlockAudio() {
    ensurePlayer();
    if (unlocked) return;
    var silent = new Audio(
      "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA"
    );
    silent.play().then(
      function () {
        unlocked = true;
      },
      function () {}
    );
    player.play().then(
      function () {
        unlocked = true;
        player.pause();
      },
      function () {}
    );
  }

  function releaseUrl() {
    if (currentUrl) {
      try {
        URL.revokeObjectURL(currentUrl);
      } catch (e) {}
      currentUrl = null;
    }
  }

  function setupBusy() {
    return setupState === "checking" || setupState === "loading";
  }

  function stopHeartPlayback(callCancel) {
    playGen += 1;
    prefetchToken += 1;
    var engine = heartEngine();
    if (
      callCancel !== false &&
      !setupBusy() &&
      setupState === "ready" &&
      engine &&
      typeof engine.cancel === "function"
    ) {
      try {
        engine.cancel();
      } catch (e) {}
    }
    if (player) {
      player.onended = null;
      player.onerror = null;
      player.onplay = null;
      try {
        player.pause();
      } catch (e2) {}
    }
    releaseUrl();
    var h = hooks();
    if (h) h.state.isPlaying = false;
  }

  function usingHeart() {
    var h = hooks();
    if (!h) return false;
    return h.state.langMode !== "zh";
  }

  function refreshVoiceUi() {
    var h = hooks();
    if (!h) return;
    var rate = realRate(h.state.speed);
    var spd075 = $("spd075");
    var spd1 = $("spd1");
    var spd125 = $("spd125");
    if (spd075) spd075.classList.toggle("active", rate === 0.75);
    if (spd1) spd1.classList.toggle("active", rate === 1);
    if (spd125) spd125.classList.toggle("active", rate === 1.25);
    var punc = $("puncBtn");
    if (punc) {
      punc.classList.toggle("active", !!h.state.readPunctuation);
      punc.textContent = h.state.readPunctuation ? "讀標點：開" : "讀標點：關";
    }
    var wbw = $("wbwBtn");
    if (wbw && h.state.langMode !== "zh") {
      wbw.textContent = h.state.isWBW ? "逐隻字：開" : "連續讀";
    }
  }

  function refreshSetupUi(info) {
    var card = $("heartSetup");
    var status = $("heartStatus");
    var retry = $("heartRetryBtn");
    var wrap = $("heartProgressWrap");
    var bar = $("heartProgressBar");
    var state = (info && info.state) || setupState;
    var progress = info && typeof info.progress === "number" ? info.progress : setupProgress;
    var message = (info && info.message) || "";
    setupState = state;
    setupProgress = progress;
    if (state === "ready") {
      if (card) card.hidden = true;
      if (retry) retry.hidden = true;
      if (wrap) wrap.classList.remove("active");
      return;
    }
    if (card) card.hidden = false;
    if (state === "error") {
      if (status) status.textContent = message || "Heart 語音未能準備。請撳重試。";
      if (retry) retry.hidden = false;
      if (wrap) wrap.classList.remove("active");
      return;
    }
    if (retry) retry.hidden = true;
    if (state === "loading") {
      var pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
      if (status) status.textContent = message || ("正在準備 Heart 語音… " + pct + "%");
      if (wrap) wrap.classList.add("active");
      if (bar) bar.style.width = pct + "%";
      return;
    }
    if (status) status.textContent = message || "正在檢查 Heart 語音…";
    if (wrap) wrap.classList.remove("active");
  }

  function bindSetup() {
    var setup = heartSetup();
    if (!setup) {
      refreshSetupUi({
        state: "error",
        progress: 0,
        message: "未載入 Heart 準備程式。英文唔會改用其他聲線。",
      });
      return;
    }
    if (!subscribed && typeof setup.subscribe === "function") {
      subscribed = true;
      setup.subscribe(function (info) {
        refreshSetupUi(info || {});
      });
    }
    if (typeof setup.ensure === "function") {
      setup.ensure().then(
        function (ok) {
          if (ok) refreshSetupUi({ state: "ready", progress: 1, message: "" });
        },
        function (err) {
          refreshSetupUi({
            state: "error",
            progress: 0,
            message: (err && err.message) || "Heart 語音準備失敗。",
          });
        }
      );
    }
  }

  function retrySetup() {
    var setup = heartSetup();
    if (!setup || typeof setup.retry !== "function") {
      refreshSetupUi({
        state: "error",
        progress: 0,
        message: "未能重試 Heart 語音。",
      });
      return;
    }
    refreshSetupUi({ state: "loading", progress: 0, message: "正在重試 Heart 語音…" });
    setup.retry().then(
      function (ok) {
        if (ok) refreshSetupUi({ state: "ready", progress: 1, message: "" });
      },
      function (err) {
        refreshSetupUi({
          state: "error",
          progress: 0,
          message: (err && err.message) || "重試失敗。",
        });
      }
    );
  }

  function cacheKey(text) {
    return text;
  }

  async function synthesizeChunk(text, gen) {
    var key = cacheKey(text);
    if (memory[key]) return memory[key];
    var engine = heartEngine();
    if (!engine || typeof engine.synthesize !== "function") {
      throw new Error("Heart 引擎未準備好");
    }
    var piece = String(text || "").slice(0, MAX_CHUNK);
    var result = await engine.synthesize(piece);
    if (gen !== playGen) return null;
    if (!result || !result.samples || !result.sampleRate) {
      throw new Error("Heart 冇返回聲音資料");
    }
    var blob = encodeWav(result.samples, result.sampleRate);
    memory[key] = blob;
    return blob;
  }

  function playBlob(blob, gen, rate) {
    return new Promise(function (resolve, reject) {
      if (gen !== playGen) {
        resolve("stale");
        return;
      }
      ensurePlayer();
      releaseUrl();
      currentUrl = URL.createObjectURL(blob);
      player.src = currentUrl;
      player.preservesPitch = true;
      try {
        player.webkitPreservesPitch = true;
      } catch (e) {}
      player.playbackRate = rate;
      player.onended = function () {
        if (gen !== playGen) {
          resolve("stale");
          return;
        }
        resolve("ended");
      };
      player.onerror = function () {
        if (gen !== playGen) {
          resolve("stale");
          return;
        }
        reject(new Error("播放失敗"));
      };
      var p = player.play();
      if (p && p.then) {
        p.then(
          function () {
            if (gen !== playGen) return;
            var h = hooks();
            if (h) h.state.isPlaying = true;
            setSpellStatus("播放緊 Heart…");
            if (originals.setPlayBtnState) originals.setPlayBtnState("stop");
          },
          function () {
            if (gen !== playGen) {
              resolve("stale");
              return;
            }
            setSpellStatus("請再撳播放（瀏覽器封鎖自動播放）");
            if (originals.setPlayBtnState) originals.setPlayBtnState("repeat");
            resolve("blocked");
          }
        );
      }
    });
  }

  async function waitUntilReady() {
    if (setupState === "ready") return true;
    var setup = heartSetup();
    if (setup && typeof setup.ensure === "function") {
      try {
        return !!(await setup.ensure());
      } catch (e) {
        return false;
      }
    }
    var engine = heartEngine();
    if (engine && typeof engine.ready === "function") {
      try {
        return !!(await engine.ready());
      } catch (e2) {
        return false;
      }
    }
    return false;
  }

  async function playHeartCurrent() {
    var h = hooks();
    if (!h) return;
    stopHeartPlayback(true);
    if (originals.stopAudio) originals.stopAudio();
    unlockAudio();
    var gen = playGen;
    var item = h.state.sentences[h.state.currentIndex];
    if (!item) return;

    setSpellStatus("準備 Heart 語音…");
    if (originals.setPlayBtnState) originals.setPlayBtnState("loading");
    var ready = await waitUntilReady();
    if (gen !== playGen) return;
    if (!ready) {
      setSpellStatus("Heart 語音未準備好，冇改用其他聲線。");
      refreshSetupUi({
        state: setupState === "loading" ? "loading" : "error",
        progress: setupProgress,
        message: "Heart 語音未準備好。可撳重試。",
      });
      if (originals.setPlayBtnState) originals.setPlayBtnState("repeat");
      return;
    }

    var speak = buildSpeakText(item, h.state.currentIndex, {
      readPunctuation: h.state.readPunctuation,
      isWBW: h.state.isWBW,
    });
    var chunks = splitChunks(speak, MAX_CHUNK);
    if (!chunks.length) {
      setSpellStatus("呢段冇可讀文字");
      if (originals.setPlayBtnState) originals.setPlayBtnState("repeat");
      return;
    }

    var rate = realRate(h.state.speed);

    try {
      for (var i = 0; i < chunks.length; i++) {
        if (gen !== playGen) return;
        var blob = await synthesizeChunk(chunks[i], gen);
        if (gen !== playGen || !blob) return;
        if (i + 1 < chunks.length) {
          var nextPrefetch = chunks[i + 1];
          var token = prefetchToken;
          synthesizeChunk(nextPrefetch, gen).catch(function () {});
          prefetchToken = token;
        } else if (h.state.currentIndex + 1 < h.state.sentences.length) {
          var nextItem = h.state.sentences[h.state.currentIndex + 1];
          var nextSpeak = buildSpeakText(nextItem, h.state.currentIndex + 1, {
            readPunctuation: h.state.readPunctuation,
            isWBW: h.state.isWBW,
          });
          var nextChunks = splitChunks(nextSpeak, MAX_CHUNK);
          if (nextChunks[0]) synthesizeChunk(nextChunks[0], gen).catch(function () {});
        }
        var outcome = await playBlob(blob, gen, rate);
        if (outcome === "stale" || outcome === "blocked") return;
      }
      if (gen !== playGen) return;
      h.state.isPlaying = false;
      setSpellStatus("讀完");
      if (originals.setPlayBtnState) originals.setPlayBtnState("repeat");
    } catch (e) {
      if (gen !== playGen) return;
      h.state.isPlaying = false;
      var msg = e && e.message ? e.message : "Heart 朗讀失敗";
      if (/cancel/i.test(msg)) return;
      setSpellStatus("Heart 朗讀失敗，冇改用其他聲線。");
      setStatus(msg + "。可再撳播放重試。");
      if (originals.setPlayBtnState) originals.setPlayBtnState("repeat");
    }
  }

  function wrappedParseText() {
    var h = hooks();
    if (!h) return originals.parseText();
    var parsed = parseItems(h.els.input.value);
    if (!parsed.items.length) {
      alert("請貼上英文段落、句子，或者以 1. 2. 開頭嘅練習。");
      h.state.sentences = [];
      return;
    }
    h.state.langMode = parsed.langMode;
    h.state.listMode = parsed.mode;
    h.state.sentences = parsed.items;
    if (h.state.langMode === "zh") {
      h.state.isWBW = false;
      h.els.wbwBtn.disabled = true;
      h.els.wbwBtn.classList.remove("active");
      if (originals.setSpeed) originals.setSpeed(0.75, false);
    } else {
      h.els.wbwBtn.disabled = false;
      if (parsed.mode === "paragraph") h.state.isWBW = false;
      h.els.wbwBtn.classList.toggle("active", !!h.state.isWBW);
      if (!h.state.speed) h.state.speed = 1;
    }
    refreshVoiceUi();
  }

  function wrappedPlayCurrent() {
    var h = hooks();
    if (!h) return;
    if (h.state.langMode === "zh") {
      stopHeartPlayback(true);
      return originals.playCurrent();
    }
    return playHeartCurrent();
  }

  function wrappedStopAudio() {
    stopHeartPlayback(true);
    if (originals.stopAudio) originals.stopAudio();
  }

  function wrappedHandleCenter() {
    var h = hooks();
    if (h && h.state.isPlaying) {
      wrappedStopAudio();
      if (originals.setPlayBtnState) originals.setPlayBtnState("repeat");
      setSpellStatus("已停止");
      return;
    }
    unlockAudio();
    wrappedPlayCurrent();
  }

  function wrappedSetSpeed(val, autoPlay) {
    var h = hooks();
    if (!h) return originals.setSpeed(val, autoPlay);
    var rate = realRate(val);
    originals.setSpeed(rate === 1 ? 1.0 : rate, false);
    h.state.speed = rate;
    persist();
    refreshVoiceUi();
    if (autoPlay && h.state.sentences.length > 0) wrappedPlayCurrent();
  }

  function wrappedToggleWBW() {
    var h = hooks();
    if (!h) return originals.toggleWBW();
    if (h.state.langMode === "zh") return;
    h.state.isWBW = !h.state.isWBW;
    h.els.wbwBtn.classList.toggle("active", h.state.isWBW);
    h.state.audioCache = {};
    persist();
    refreshVoiceUi();
    if (h.state.sentences.length > 0) wrappedPlayCurrent();
  }

  function wrappedTogglePunc() {
    var h = hooks();
    if (!h) return originals.togglePunc();
    h.state.readPunctuation = !h.state.readPunctuation;
    h.els.puncBtn.classList.toggle("active", h.state.readPunctuation);
    h.state.audioCache = {};
    persist();
    refreshVoiceUi();
    if (h.state.sentences.length > 0) wrappedPlayCurrent();
  }

  function wrappedStart() {
    unlockAudio();
    wrappedParseText();
    var h = hooks();
    if (!h || h.state.sentences.length === 0) return;
    h.toggleInputSection(true);
    h.state.currentIndex = 0;
    h.state.started = true;
    h.state.audioCache = {};
    h.els.peekBtn.disabled = false;
    h.enableControls(true);
    h.updateDisplay();
    h.updatePeekView();
    persist();
    wrappedPlayCurrent();
  }

  function wrappedInit() {
    var h = hooks();
    loadSavedExtras();
    originals.init();
    if (h) {
      h.state.voiceEngine = "heart";
      if (!h.state.speed) h.state.speed = 1;
      refreshVoiceUi();
    }
    bindSetup();
  }

  function bindUi() {
    var retry = $("heartRetryBtn");
    if (retry && !retry._heartBound) {
      retry._heartBound = true;
      retry.addEventListener("click", function () {
        retrySetup();
      });
    }
  }

  function bindLifecycle() {
    if (global._heartUiLifecycle) return;
    global._heartUiLifecycle = true;
    function halt() {
      stopHeartPlayback(true);
      if (originals.stopAudio) originals.stopAudio();
    }
    global.addEventListener("pagehide", halt);
    global.addEventListener("beforeunload", halt);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) halt();
    });
  }

  function install() {
    var h = hooks();
    if (!h || installed) {
      bindUi();
      refreshVoiceUi();
      return;
    }
    originals.parseText = global.parseText;
    originals.playCurrent = global.playCurrent;
    originals.stopAudio = global.stopAudio;
    originals.handleCenterButton = global.handleCenterButton;
    originals.setSpeed = global.setSpeed;
    originals.toggleWBW = global.toggleWBW;
    originals.togglePunc = global.togglePunc;
    originals.startSpelling = global.startSpelling;
    originals.init = global.init;
    originals.setPlayBtnState = global.setPlayBtnState;
    originals.unlockAudio = global.unlockAudio;
    originals.saveSpellingProgress = global.saveSpellingProgress;
    global.saveSpellingProgress = function () {
      originals.saveSpellingProgress();
      persistExtras();
    };

    h.state.voiceEngine = "heart";
    if (!h.state.speed) h.state.speed = 1;
    if (typeof h.state.listMode !== "string") h.state.listMode = "numbered";

    global.parseText = wrappedParseText;
    global.playCurrent = wrappedPlayCurrent;
    global.stopAudio = wrappedStopAudio;
    global.handleCenterButton = wrappedHandleCenter;
    global.setSpeed = wrappedSetSpeed;
    global.toggleWBW = wrappedToggleWBW;
    global.togglePunc = wrappedTogglePunc;
    global.startSpelling = wrappedStart;
    global.init = wrappedInit;
    global.unlockAudio = function () {
      unlockAudio();
      if (originals.unlockAudio) originals.unlockAudio();
    };

    installed = true;
    bindUi();
    bindLifecycle();
    refreshVoiceUi();
    refreshSetupUi({ state: "checking", progress: 0, message: "正在檢查 Heart 語音…" });
  }

  global.AlphaHeartUI = {
    install: install,
    stop: function () {
      stopHeartPlayback(true);
    },
    retry: retrySetup,
    _test: {
      parseItems: parseItems,
      splitChunks: splitChunks,
      expandPunctuation: expandPunctuation,
      buildSpeakText: buildSpeakText,
      heartPlaybackRate: heartPlaybackRate,
      encodeWav: encodeWav,
      stripListNumber: stripListNumber,
      realRate: realRate,
      MAX_CHUNK: MAX_CHUNK,
      ownerWindow: ownerWindow,
    },
  };

  if (hooks()) install();
  else if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      if (hooks()) install();
    });
  }
})(window);
