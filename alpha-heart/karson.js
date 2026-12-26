/* Karson Learn Heart bridge. Hub owns AlphaHeart + HeartSetup.
 * Child / nested srcdoc frames call the owning Karson hub. Never window.top. */
(function (global) {
  "use strict";

  var MAX_CHARS = 200;
  var SLOW_MS = 380;
  var playGen = 0;
  var synthBusy = false;
  var setupReady = false;
  var player = null;
  var currentUrl = null;
  var memory = Object.create(null);
  var unlocked = false;
  var slowTimer = null;
  var statusEl = null;
  var lastStatus = { state: "checking", progress: 0, message: "" };

  function isHubWindow(win) {
    if (!win) return false;
    try {
      var href = String((win.location && (win.location.pathname || win.location.href)) || "");
      if (/Karson_Learn\.html/i.test(href) && win.KarsonHeart) return true;
    } catch (e) {}
    try {
      if (win.KarsonHeart && win.AlphaHeart && win.HeartSetup && win.document && win.document.getElementById("app-frame")) {
        return true;
      }
    } catch (e2) {}
    return false;
  }

  function findOwningHub(fromWin) {
    var w = fromWin || global;
    for (var i = 0; i < 8; i++) {
      if (isHubWindow(w)) return w;
      try {
        if (!w.parent || w.parent === w) break;
        w = w.parent;
      } catch (e) {
        break;
      }
    }
    return isHubWindow(global) ? global : null;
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

  function splitChunks(text) {
    var src = String(text || "").replace(/\s+/g, " ").trim();
    if (!src) return [];
    if (src.length <= MAX_CHARS) return [src];
    var chunks = [];
    var rest = src;
    while (rest.length > MAX_CHARS) {
      var windowText = rest.slice(0, MAX_CHARS);
      var cut = -1;
      var marks = [". ", "? ", "! ", "; ", ": ", ", ", " "];
      for (var i = 0; i < marks.length; i++) {
        var idx = windowText.lastIndexOf(marks[i]);
        if (idx >= Math.floor(MAX_CHARS * 0.4)) {
          cut = idx + marks[i].length;
          break;
        }
      }
      if (cut < 1) cut = MAX_CHARS;
      var piece = rest.slice(0, cut).trim();
      if (piece) chunks.push(piece);
      rest = rest.slice(cut).trim();
    }
    if (rest) chunks.push(rest);
    return chunks;
  }

  function realRate(rate) {
    var n = Number(rate);
    if (!isFinite(n) || n <= 0) return 1;
    return n;
  }

  function ensurePlayer() {
    if (player) return player;
    player = new Audio();
    player.preload = "auto";
    player.setAttribute("playsinline", "true");
    player.setAttribute("webkit-playsinline", "true");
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
    silent.setAttribute("playsinline", "true");
    silent.play().then(
      function () {
        unlocked = true;
      },
      function () {}
    );
    var p = player.play();
    if (p && p.then) {
      p.then(
        function () {
          unlocked = true;
          try {
            player.pause();
          } catch (e) {}
        },
        function () {}
      );
    }
  }

  function releaseUrl() {
    if (currentUrl) {
      try {
        URL.revokeObjectURL(currentUrl);
      } catch (e) {}
      currentUrl = null;
    }
  }

  function hideSlow() {
    if (slowTimer) {
      clearTimeout(slowTimer);
      slowTimer = null;
    }
    if (statusEl && statusEl.getAttribute("data-heart-play") === "1") {
      statusEl.hidden = true;
    }
  }

  function showSlow(text) {
    ensureStatusEl();
    if (!statusEl) return;
    statusEl.hidden = false;
    statusEl.setAttribute("data-heart-play", "1");
    statusEl.textContent = text || "準備讀音…";
  }

  function ensureStatusEl() {
    var doc = global.document;
    if (!doc || !doc.body) return;
    if (statusEl && statusEl.parentNode) return;
    statusEl = doc.getElementById("karson-heart-status");
    if (statusEl) return;
    statusEl = doc.createElement("div");
    statusEl.id = "karson-heart-status";
    statusEl.setAttribute("role", "status");
    statusEl.hidden = true;
    statusEl.style.cssText =
      "position:fixed;left:12px;bottom:12px;z-index:100002;max-width:min(360px,calc(100vw - 24px));" +
      "background:rgba(31,42,55,0.94);color:#f5f3ff;border:1px solid rgba(196,181,253,0.45);" +
      "border-radius:12px;padding:8px 12px;font:700 12px/1.4 Segoe UI,PingFang HK,Microsoft JhengHei,sans-serif;" +
      "box-shadow:0 8px 20px rgba(0,0,0,0.28);";
    doc.body.appendChild(statusEl);
  }

  function friendlySetupMessage(snap) {
    var state = snap && snap.state;
    var pct = Math.round(Math.max(0, Math.min(1, Number(snap && snap.progress) || 0)) * 100);
    if (state === "ready") return "Heart 讀音準備好";
    if (state === "loading") return "準備讀音… " + pct + "%";
    if (state === "checking") return "檢查 Heart 讀音…";
    if (state === "error") return (snap && snap.message) || "Heart 讀音未準備好，請撳 Retry";
    return (snap && snap.message) || "";
  }

  function paintSetup(snap) {
    lastStatus = snap || lastStatus;
    if (snap && snap.state === "ready") setupReady = true;
    var chip = global.document && global.document.getElementById("heart-setup-chip");
    if (chip) {
      var msg = chip.querySelector(".hs-msg");
      if (msg) msg.textContent = friendlySetupMessage(snap);
    }
  }

  function stopPlayback(callEngineCancel) {
    playGen += 1;
    hideSlow();
    if (player) {
      try {
        player.onended = null;
        player.onerror = null;
        player.pause();
        player.removeAttribute("src");
        player.load();
      } catch (e) {}
    }
    releaseUrl();
    if (callEngineCancel && setupReady && synthBusy && global.AlphaHeart && typeof global.AlphaHeart.cancel === "function") {
      try {
        global.AlphaHeart.cancel();
      } catch (e2) {}
    }
    synthBusy = false;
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
      player.playbackRate = realRate(rate);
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
        reject(new Error("Heart 播放失敗"));
      };
      var p = player.play();
      if (p && p.then) {
        p.then(
          function () {},
          function () {
            if (gen !== playGen) {
              resolve("stale");
              return;
            }
            reject(new Error("請再撳一次先聽到 Heart 讀音"));
          }
        );
      }
    });
  }

  function synthesizeChunk(text, gen) {
    var key = text;
    if (memory[key]) return Promise.resolve(memory[key]);
    if (!global.AlphaHeart || typeof global.AlphaHeart.synthesize !== "function") {
      return Promise.reject(new Error("Heart 引擎未載入"));
    }
    synthBusy = true;
    return global.AlphaHeart.synthesize(text).then(function (result) {
      synthBusy = false;
      if (gen !== playGen) return null;
      if (!result || !result.samples || !result.sampleRate) {
        throw new Error("Heart 冇返回聲音資料");
      }
      var blob = encodeWav(result.samples, result.sampleRate);
      memory[key] = blob;
      return blob;
    }, function (err) {
      synthBusy = false;
      throw err;
    });
  }

  function speakEnglish(text, rate) {
    unlockAudio();
    var chunks = splitChunks(text);
    if (!chunks.length) return Promise.resolve("empty");
    stopPlayback(true);
    var gen = playGen;
    var useRate = realRate(rate);
    slowTimer = setTimeout(function () {
      if (gen === playGen) showSlow("準備讀音…");
    }, SLOW_MS);

    var ready = Promise.resolve(true);
    if (global.HeartSetup && typeof global.HeartSetup.ensure === "function") {
      ready = global.HeartSetup.ensure();
    }

    return ready.then(function (ok) {
      if (gen !== playGen) return "stale";
      if (!ok) throw new Error("Heart 讀音未準備好");
      var chain = Promise.resolve();
      chunks.forEach(function (chunk) {
        chain = chain.then(function (prev) {
          if (prev === "stale" || gen !== playGen) return "stale";
          return synthesizeChunk(chunk, gen).then(function (blob) {
            if (!blob || gen !== playGen) return "stale";
            hideSlow();
            return playBlob(blob, gen, useRate);
          });
        });
      });
      return chain;
    }).then(
      function (result) {
        if (gen === playGen) hideSlow();
        return result;
      },
      function (err) {
        if (gen === playGen) {
          hideSlow();
          showSlow((err && err.message) || "Heart 讀音失敗，請撳 Retry");
        }
        throw err;
      }
    );
  }

  function bindHubGuards() {
    var doc = global.document;
    if (!doc) return;
    function onGesture() {
      unlockAudio();
    }
    doc.addEventListener("pointerdown", onGesture, true);
    doc.addEventListener("touchstart", onGesture, true);
    doc.addEventListener("click", function (ev) {
      var item = ev.target && ev.target.closest && ev.target.closest(".menu-item, #menu-toggle, #btn-back-themes");
      if (item) stopPlayback(true);
    }, true);
    global.addEventListener("pagehide", function () {
      stopPlayback(true);
    });
    doc.addEventListener("visibilitychange", function () {
      if (doc.hidden) stopPlayback(true);
    });
    var frame = doc.getElementById("app-frame");
    if (frame) {
      frame.addEventListener("load", function () {
        stopPlayback(true);
      });
    }
  }

  function bridgeSource() {
    return (
      "(function(){" +
      "if(window.__karsonHeartBridge)return;window.__karsonHeartBridge=1;" +
      "function hub(){var w=window;for(var i=0;i<8;i++){try{if(w.KarsonHeart&&w.AlphaHeart&&w.HeartSetup)return w;}catch(e){}" +
      "try{if(!w.parent||w.parent===w)break;w=w.parent;}catch(e2){break;}}return null;}" +
      "function looksEnglish(u){var lang=String((u&&u.lang)||'').toLowerCase();" +
      "if(lang.indexOf('en')===0)return true;if(lang.indexOf('zh')===0||lang.indexOf('yue')===0)return false;" +
      "var t=String((u&&u.text)||'');return /[A-Za-z]/.test(t)&&!/[\\u4e00-\\u9fff]/.test(t);}" +
      "function chosenRate(){var sel=document.getElementById('speed-select');" +
      "if(sel){var n=parseFloat(sel.value);if(isFinite(n)&&n>0)return n;}return 1;}" +
      "function polyfill(){if(!window.speechSynthesis){window.speechSynthesis={speaking:false,pending:false,paused:false," +
      "cancel:function(){},pause:function(){},resume:function(){},getVoices:function(){return [];}," +
      "speak:function(){},addEventListener:function(){},removeEventListener:function(){}};}" +
      "if(typeof window.SpeechSynthesisUtterance!=='function'){window.SpeechSynthesisUtterance=function(text){this.text=text||'';this.lang='';this.rate=1;this.voice=null;this.onend=null;this.onerror=null;this.onstart=null;};}}" +
      "function patchSynth(synth){if(!synth||synth.__karsonHeartPatched)return;synth.__karsonHeartPatched=1;" +
      "var origSpeak=synth.speak?synth.speak.bind(synth):function(){};" +
      "var origCancel=synth.cancel?synth.cancel.bind(synth):function(){};" +
      "synth.cancel=function(){var h=hub();if(h&&h.KarsonHeart)h.KarsonHeart.stopPlayback();try{origCancel();}catch(e){}};" +
      "synth.speak=function(u){if(!looksEnglish(u)){return origSpeak(u);}var h=hub();if(!h||!h.KarsonHeart){" +
      "if(u&&typeof u.onerror==='function')try{u.onerror({error:'heart-missing'});}catch(e){}return;}" +
      "h.KarsonHeart.unlock();if(u&&typeof u.onstart==='function')try{u.onstart();}catch(e2){}" +
      "h.KarsonHeart.speak(String(u.text||''),chosenRate()).then(function(result){" +
      "if(result==='stale')return;if(u&&typeof u.onend==='function')try{u.onend();}catch(e3){}}," +
      "function(){if(u&&typeof u.onerror==='function')try{u.onerror({error:'heart-failed'});}catch(e4){}" +
      "else if(u&&typeof u.onend==='function')try{u.onend();}catch(e5){}});};}" +
      "function paintVoice(){var el=document.getElementById('voice-info');if(!el)return;" +
      "var yue=(el.textContent||'').split('粵語：')[1]||'系統預設粵語（再按朗讀掣可停止）';" +
      "if((el.textContent||'').indexOf('Heart')<0)el.textContent='英文：Heart · 粵語：'+yue;}" +
      "function inject(html){if(!html||html.indexOf('data-karson-heart-bridge')>=0)return html;" +
      "var src=window.__karsonHeartBridgeSrc||'';if(!src)return html;" +
      "var tag='<script data-karson-heart-bridge=\"1\">'+src+'<\\/script>';" +
      "if(/<head[^>]*>/i.test(html))return html.replace(/<head[^>]*>/i,function(m){return m+tag;});return tag+html;}" +
      "function patchFrames(){var proto=window.HTMLIFrameElement&&HTMLIFrameElement.prototype;if(!proto||proto.__karsonHeartSrcdoc)return;" +
      "var desc=Object.getOwnPropertyDescriptor(proto,'srcdoc');if(!desc||!desc.set)return;proto.__karsonHeartSrcdoc=1;" +
      "Object.defineProperty(proto,'srcdoc',{configurable:true,enumerable:desc.enumerable,get:function(){return desc.get.call(this);}," +
      "set:function(v){desc.set.call(this,inject(String(v==null?'':v)));}});}" +
      "function bindHubApis(){var h=hub();if(!h)return;try{window.HeartSetup=h.HeartSetup;window.AlphaHeart=h.AlphaHeart;}catch(e){}}" +
      "function gesture(){var h=hub();if(h&&h.KarsonHeart)h.KarsonHeart.unlock();}" +
      "if(document.currentScript&&document.currentScript.textContent)window.__karsonHeartBridgeSrc=document.currentScript.textContent;" +
      "polyfill();bindHubApis();patchSynth(window.speechSynthesis);patchFrames();" +
      "document.addEventListener('pointerdown',gesture,true);document.addEventListener('touchstart',gesture,true);" +
      "document.addEventListener('DOMContentLoaded',function(){bindHubApis();paintVoice();setTimeout(paintVoice,400);});" +
      "setTimeout(paintVoice,0);" +
      "})();"
    );
  }

  function injectBridge(html) {
    var src = String(html == null ? "" : html);
    if (!src || src.indexOf("data-karson-heart-bridge") >= 0) return src;
    var tag = '<script data-karson-heart-bridge="1">' + bridgeSource() + "</script>";
    if (/<head[^>]*>/i.test(src)) {
      return src.replace(/<head[^>]*>/i, function (m) {
        return m + tag;
      });
    }
    return tag + src;
  }

  function patchSrcdoc() {
    var proto = global.HTMLIFrameElement && global.HTMLIFrameElement.prototype;
    if (!proto || proto.__karsonHeartSrcdoc) return;
    var desc = Object.getOwnPropertyDescriptor(proto, "srcdoc");
    if (!desc || typeof desc.set !== "function") return;
    proto.__karsonHeartSrcdoc = true;
    Object.defineProperty(proto, "srcdoc", {
      configurable: true,
      enumerable: desc.enumerable,
      get: function () {
        return desc.get.call(this);
      },
      set: function (value) {
        desc.set.call(this, injectBridge(value));
      },
    });
  }

  function bootHub() {
    patchSrcdoc();
    function afterDom() {
      bindHubGuards();
      ensureStatusEl();
    }
    if (global.document && global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", afterDom);
    } else {
      afterDom();
    }
    if (global.HeartSetup && typeof global.HeartSetup.subscribe === "function") {
      global.HeartSetup.subscribe(paintSetup);
    }
    if (global.HeartSetup && typeof global.HeartSetup.ensure === "function") {
      global.HeartSetup.ensure();
    }
  }

  var KarsonHeart = {
    unlock: unlockAudio,
    speak: speakEnglish,
    stopPlayback: function () {
      stopPlayback(true);
    },
    encodeWav: encodeWav,
    splitChunks: splitChunks,
    realRate: realRate,
    injectBridge: injectBridge,
    findOwningHub: findOwningHub,
    MAX_CHARS: MAX_CHARS,
  };

  global.KarsonHeart = KarsonHeart;

  function maybeBootHub() {
    if (global.__karsonHeartHubBooted) return;
    var href = "";
    try {
      href = String((global.location && global.location.href) || "");
    } catch (e) {}
    var hasFrame = !!(global.document && global.document.getElementById && global.document.getElementById("app-frame"));
    if (/Karson_Learn\.html/i.test(href) || hasFrame) {
      global.__karsonHeartHubBooted = true;
      bootHub();
    }
  }

  maybeBootHub();
  if (global.document && global.document.readyState === "loading") {
    global.document.addEventListener("DOMContentLoaded", maybeBootHub);
  }
})(typeof window !== "undefined" ? window : self);
