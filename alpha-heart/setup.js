/* Heart auto-setup for Alpha Learn and Karson Learn hubs. Classic script.
 * Load after alpha-heart/client.js. Child frames must call parent.HeartSetup
 * and parent.AlphaHeart on the owning hub. Nested Home frames use parent only. */
(function (global) {
  "use strict";

  var LOCK_NAME = "alpha-heart-kokoro-prepare";
  var CHIP_ID = "heart-setup-chip";
  var STYLE_ID = "heart-setup-chip-style";
  var READY_HIDE_MS = 2200;
  var PARENT_WAIT_MS = 4000;
  var SHELL_WARN = "語音可用，但未能儲存離線頁面。連網後再試";
  var SHELL_WAIT = "Heart voice ready. Saving the offline page… please wait briefly.";
  var SHELL_BOTH = "Heart voice ready. Offline page saved.";
  var listeners = [];
  var snapshot = {
    state: "checking",
    progress: 0,
    message: "Checking Heart voice…",
  };
  var ensurePromise = null;
  var autoStarted = false;
  var swStarted = false;
  var swBusy = false;
  var chipHideTimer = null;
  var onlineBound = false;
  var ownerMode = "self";
  var parentWait = null;
  var shellPhase = "idle";
  var shellFailed = false;
  var shellReady = false;
  var watchedWorkers = [];

  function copyStatus(src) {
    return {
      state: src.state,
      progress: src.progress,
      message: src.message,
    };
  }

  function clamp01(n) {
    n = Number(n);
    if (!isFinite(n)) return 0;
    if (n < 0) return 0;
    if (n > 1) return 1;
    return n;
  }

  function pctText(p) {
    return Math.round(clamp01(p) * 100) + "%";
  }

  function emit() {
    var payload = copyStatus(snapshot);
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](payload);
      } catch (e) {}
    }
    renderChip();
  }

  function setStatus(state, progress, message) {
    snapshot.state = state;
    snapshot.progress = clamp01(progress);
    snapshot.message = String(message || "");
    emit();
  }

  function parentWindow() {
    try {
      if (global.parent && global.parent !== global) return global.parent;
    } catch (e) {}
    return null;
  }

  function parentLooksLikeHub(win) {
    if (!win) return false;
    try {
      var href = String((win.location && (win.location.pathname || win.location.href)) || "");
      if (/Alpha_Learn\.html|Karson_Learn\.html/i.test(href)) return true;
    } catch (e) {}
    try {
      if (win.HeartSetup && typeof win.HeartSetup.ensure === "function") return true;
    } catch (e2) {}
    return false;
  }

  function parentHeartSetup() {
    var p = parentWindow();
    if (!p) return null;
    try {
      if (p.HeartSetup && typeof p.HeartSetup.ensure === "function") return p.HeartSetup;
    } catch (e) {}
    return null;
  }

  function isChildOfHub() {
    var p = parentWindow();
    if (!p) return false;
    return parentLooksLikeHub(p);
  }

  function hubKind() {
    var href = "";
    try {
      href = String(
        (global.document && (document.baseURI || document.URL)) ||
          (global.location && global.location.href) ||
          ""
      );
    } catch (e) {}
    if (/Karson_Learn\.html/i.test(href)) return "karson";
    if (/Alpha_Learn\.html/i.test(href)) return "alpha";
    try {
      var path = String((global.location && global.location.pathname) || "");
      if (/Karson_Learn\.html/i.test(path)) return "karson";
      if (/Alpha_Learn\.html/i.test(path)) return "alpha";
    } catch (e2) {}
    return "";
  }

  function isTopLevelHub() {
    return ownerMode === "self" && !!hubKind();
  }

  function engine() {
    return global.AlphaHeart || null;
  }

  function isOffline() {
    try {
      return global.navigator && global.navigator.onLine === false;
    } catch (e) {
      return false;
    }
  }

  function friendlyError(err) {
    var raw = err && err.message ? String(err.message) : "";
    if (isOffline()) {
      return "Heart voice is not saved on this device yet. Connect to the internet, then tap Retry.";
    }
    if (/not cached|offline voice assets/i.test(raw)) {
      return "Heart voice still needs a download. Tap Retry.";
    }
    if (raw) return "Heart voice could not finish (" + raw + "). Tap Retry.";
    return "Heart voice could not finish. Tap Retry.";
  }

  function hubSwFile() {
    return hubKind() === "karson" ? "karson-heart-sw.js" : "alpha-heart-sw.js";
  }

  function hubScope() {
    return hubKind() === "karson" ? "./Karson_Learn.html" : "./Alpha_Learn.html";
  }

  function hubClientUrl() {
    try {
      return String(
        (global.document && (document.baseURI || document.URL)) ||
          (global.location && global.location.href) ||
          ""
      );
    } catch (e) {
      return "";
    }
  }

  function workerLooksLikeHub(worker) {
    if (!worker) return false;
    var url = "";
    try {
      url = String(worker.scriptURL || "");
    } catch (e) {}
    if (!url) return false;
    return url.indexOf(hubSwFile()) !== -1;
  }

  function hubControllerPresent() {
    try {
      var sw = global.navigator && global.navigator.serviceWorker;
      return !!(sw && workerLooksLikeHub(sw.controller));
    } catch (e) {
      return false;
    }
  }

  function registrationHasWorkingHubWorker(reg) {
    return !!(reg && workerLooksLikeHub(reg.active));
  }

  function checkWorkingHubSw() {
    if (hubControllerPresent()) return Promise.resolve(true);
    var sw = global.navigator && global.navigator.serviceWorker;
    if (!sw || typeof sw.getRegistration !== "function") {
      return Promise.resolve(false);
    }
    var clientUrl = hubClientUrl();
    return Promise.resolve()
      .then(function () {
        return sw.getRegistration(clientUrl);
      })
      .then(function (reg) {
        return registrationHasWorkingHubWorker(reg);
      })
      .catch(function () {
        return false;
      });
  }

  function markShellPending() {
    if (shellReady && hubControllerPresent()) return;
    shellPhase = "pending";
    shellFailed = false;
    renderChip();
  }

  function markShellReady() {
    shellPhase = "ready";
    shellReady = true;
    shellFailed = false;
    swBusy = false;
    renderChip();
  }

  function markShellFailed() {
    swBusy = false;
    swStarted = false;
    if (hubControllerPresent()) {
      markShellReady();
      return;
    }
    shellPhase = "failed";
    shellFailed = true;
    shellReady = false;
    renderChip();
  }

  function settleShellFailure() {
    return checkWorkingHubSw().then(function (ok) {
      if (ok) markShellReady();
      else markShellFailed();
    });
  }

  function alreadyWatching(worker) {
    for (var i = 0; i < watchedWorkers.length; i++) {
      if (watchedWorkers[i] === worker) return true;
    }
    return false;
  }

  function watchWorker(worker, reg) {
    if (!worker || alreadyWatching(worker)) return;
    watchedWorkers.push(worker);
    function onState() {
      var st = "";
      try {
        st = String(worker.state || "");
      } catch (e) {}
      if (st === "redundant") {
        settleShellFailure();
        return;
      }
      if (st === "activated" || registrationHasWorkingHubWorker(reg) || hubControllerPresent()) {
        markShellReady();
        return;
      }
      if (st === "installing" || st === "installed" || st === "activating") {
        markShellPending();
      }
    }
    try {
      if (typeof worker.addEventListener === "function") {
        worker.addEventListener("statechange", onState);
      }
    } catch (e2) {}
    onState();
  }

  function watchRegistration(reg) {
    if (!reg) {
      return settleShellFailure();
    }
    try {
      if (typeof reg.addEventListener === "function") {
        reg.addEventListener("updatefound", function () {
          if (reg.installing) {
            markShellPending();
            watchWorker(reg.installing, reg);
          }
        });
      }
    } catch (e) {}
    if (reg.installing) watchWorker(reg.installing, reg);
    if (reg.waiting) watchWorker(reg.waiting, reg);
    if (registrationHasWorkingHubWorker(reg) && !reg.installing) {
      markShellReady();
      return Promise.resolve(true);
    }
    if (reg.installing || reg.waiting) {
      markShellPending();
      return Promise.resolve(false);
    }
    return settleShellFailure();
  }

  function ensureChipStyle() {
    var doc = global.document;
    if (!doc || doc.getElementById(STYLE_ID)) return;
    var style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      "#" +
      CHIP_ID +
      "{box-sizing:border-box;position:relative;z-index:2;display:flex;align-items:center;gap:8px;" +
      "margin:0;padding:6px 10px;font:600 12px/1.35 system-ui,sans-serif;color:#1f2937;" +
      "background:#f5f3ff;border-bottom:1px solid #ddd6fe;}" +
      "#" +
      CHIP_ID +
      "[hidden]{display:none!important;}" +
      "#" +
      CHIP_ID +
      ".hs-warn{color:#9a3412;background:#fff7ed;border-bottom-color:#fdba74;}" +
      "#" +
      CHIP_ID +
      " .hs-msg{flex:1;min-width:0;}" +
      "#" +
      CHIP_ID +
      " .hs-bar{flex:0 0 72px;height:6px;border-radius:99px;background:#ede9fe;overflow:hidden;}" +
      "#" +
      CHIP_ID +
      " .hs-bar>i{display:block;height:100%;width:0;background:#7c3aed;}" +
      "#" +
      CHIP_ID +
      " button{flex:0 0 auto;border:0;border-radius:8px;padding:4px 8px;font:700 12px/1.2 system-ui,sans-serif;" +
      "background:#7c3aed;color:#fff;cursor:pointer;}" +
      "#" +
      CHIP_ID +
      ".hs-warn button{background:#c2410c;}";
    (doc.head || doc.documentElement).appendChild(style);
  }

  function chipHost() {
    var doc = global.document;
    if (!doc || !doc.body) return null;
    var el = doc.getElementById(CHIP_ID);
    if (el) return el;
    el = doc.createElement("div");
    el.id = CHIP_ID;
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.hidden = true;
    var msg = doc.createElement("span");
    msg.className = "hs-msg";
    var bar = doc.createElement("span");
    bar.className = "hs-bar";
    var fill = doc.createElement("i");
    bar.appendChild(fill);
    var btn = doc.createElement("button");
    btn.type = "button";
    btn.textContent = "Retry";
    btn.addEventListener("click", function () {
      HeartSetup.retry();
    });
    el.appendChild(msg);
    el.appendChild(bar);
    el.appendChild(btn);
    doc.body.insertBefore(el, doc.body.firstChild);
    return el;
  }

  function chipMessage() {
    if (snapshot.state !== "ready") return snapshot.message;
    if (shellFailed) return SHELL_WARN;
    if (shellPhase === "pending") return SHELL_WAIT;
    if (shellReady) return SHELL_BOTH;
    return snapshot.message;
  }

  function shellHoldChip() {
    return snapshot.state === "ready" && (shellFailed || shellPhase === "pending");
  }

  function renderChip() {
    if (!isTopLevelHub()) return;
    var doc = global.document;
    if (!doc || !doc.body) return;
    ensureChipStyle();
    var el = chipHost();
    if (!el) return;
    var msg = el.querySelector(".hs-msg");
    var fill = el.querySelector(".hs-bar > i");
    var btn = el.querySelector("button");
    var warn = snapshot.state === "ready" && shellFailed;
    if (msg) msg.textContent = chipMessage();
    if (fill) fill.style.width = pctText(snapshot.progress);
    if (btn) btn.hidden = !(snapshot.state === "error" || warn);
    el.className = warn ? "hs-warn" : "";
    if (warn) el.setAttribute("role", "alert");
    else el.setAttribute("role", "status");
    if (chipHideTimer) {
      clearTimeout(chipHideTimer);
      chipHideTimer = null;
    }
    if (snapshot.state === "ready" && !shellHoldChip()) {
      el.hidden = false;
      chipHideTimer = setTimeout(function () {
        chipHideTimer = null;
        if (snapshot.state === "ready" && !shellHoldChip() && el) el.hidden = true;
      }, READY_HIDE_MS);
      return;
    }
    el.hidden = snapshot.state === "checking" && snapshot.progress === 0 && !snapshot.message;
    if (
      snapshot.state === "checking" ||
      snapshot.state === "loading" ||
      snapshot.state === "error" ||
      shellHoldChip()
    ) {
      el.hidden = false;
    }
  }

  function registerRuntimeWorker() {
    var nav = global.navigator;
    if (!nav || !nav.serviceWorker || typeof nav.serviceWorker.register !== "function") {
      return Promise.resolve(false);
    }
    var scriptUrl;
    var scope;
    try {
      scriptUrl = new URL("./alpha-heart/runtime-sw.js", document.baseURI).href;
      scope = new URL("./alpha-heart/", document.baseURI).href;
    } catch (e) {
      scriptUrl = "./alpha-heart/runtime-sw.js";
      scope = "./alpha-heart/";
    }
    try {
      return Promise.resolve(nav.serviceWorker.register(scriptUrl, { scope: scope })).then(
        function () {
          return true;
        },
        function () {
          return false;
        }
      );
    } catch (e2) {
      return Promise.resolve(false);
    }
  }

  function registerOfflineWorker(force) {
    if (!isTopLevelHub()) return;
    if (swBusy) return;
    if (swStarted && !force && !shellFailed) return;
    swStarted = true;
    swBusy = true;
    if (hubControllerPresent()) markShellReady();
    else markShellPending();
    var nav = global.navigator;
    if (!nav || !nav.serviceWorker || typeof nav.serviceWorker.register !== "function") {
      settleShellFailure();
      return;
    }
    var scriptRel = hubKind() === "karson" ? "./karson-heart-sw.js" : "./alpha-heart-sw.js";
    var scope = hubScope();
    var scriptUrl;
    try {
      scriptUrl = new URL(scriptRel, document.baseURI).href;
    } catch (e) {
      scriptUrl = scriptRel;
    }
    var started;
    try {
      started = Promise.all([
        nav.serviceWorker.register(scriptUrl, { scope: scope }),
        registerRuntimeWorker(),
      ]).then(function (pair) {
        return pair[0];
      });
    } catch (e2) {
      settleShellFailure();
      return;
    }
    Promise.resolve(started).then(
      function (reg) {
        return watchRegistration(reg);
      },
      function () {
        return settleShellFailure();
      }
    ).then(
      function () {
        if (shellPhase !== "pending") swBusy = false;
      },
      function () {
        settleShellFailure();
      }
    );
  }

  function bindOnlineRetry() {
    if (onlineBound || !global.addEventListener) return;
    onlineBound = true;
    global.addEventListener("online", function () {
      if (snapshot.state === "error") HeartSetup.retry();
      else if (shellFailed) registerOfflineWorker(true);
    });
  }

  function waitForParentSetup() {
    if (parentWait) return parentWait;
    parentWait = new Promise(function (resolve) {
      var start = Date.now();
      function tick() {
        var api = parentHeartSetup();
        if (api) {
          resolve(api);
          return;
        }
        if (Date.now() - start >= PARENT_WAIT_MS) {
          resolve(null);
          return;
        }
        setTimeout(tick, 40);
      }
      tick();
    });
    return parentWait;
  }

  function proxyCall(method, arg) {
    var api = parentHeartSetup();
    if (api && typeof api[method] === "function") {
      return method === "subscribe" ? api.subscribe(arg) : api[method]();
    }
    if (method === "subscribe") {
      waitForParentSetup().then(function (readyApi) {
        if (readyApi) readyApi.subscribe(arg);
        else {
          try {
            arg({
              state: "error",
              progress: 0,
              message: "Heart setup is not available on the parent hub.",
            });
          } catch (e) {}
        }
      });
      return function () {};
    }
    return waitForParentSetup().then(function (readyApi) {
      if (!readyApi) return false;
      return readyApi[method]();
    });
  }

  function checkReady() {
    var heart = engine();
    if (!heart || typeof heart.ready !== "function") {
      return Promise.resolve(false);
    }
    return Promise.resolve()
      .then(function () {
        return heart.ready();
      })
      .then(function (ok) {
        return !!ok;
      })
      .catch(function () {
        return false;
      });
  }

  function prepareEngine() {
    var heart = engine();
    if (!heart || typeof heart.prepare !== "function") {
      return Promise.reject(new Error("Heart engine is not loaded"));
    }
    return heart.prepare(function (fraction) {
      var p = clamp01(fraction);
      setStatus("loading", p, "Preparing Heart voice… " + pctText(p));
    });
  }

  function runPrepareLocked() {
    var locks = global.navigator && global.navigator.locks;
    function afterLock() {
      return checkReady().then(function (cached) {
        if (cached) {
          setStatus("ready", 1, "Heart voice ready");
          return true;
        }
        if (isOffline()) {
          setStatus(
            "error",
            snapshot.progress,
            "Heart voice is not saved on this device yet. Connect to the internet, then tap Retry."
          );
          return false;
        }
        setStatus("loading", snapshot.progress || 0, "Preparing Heart voice… " + pctText(snapshot.progress || 0));
        return prepareEngine().then(function () {
          setStatus("ready", 1, "Heart voice ready");
          return true;
        });
      });
    }
    if (locks && typeof locks.request === "function") {
      setStatus("loading", snapshot.progress, "Waiting to prepare Heart voice…");
      return locks.request(LOCK_NAME, { mode: "exclusive" }, function () {
        return afterLock();
      });
    }
    return afterLock();
  }

  function runEnsure() {
    setStatus("checking", 0, "Checking Heart voice…");
    var heart = engine();
    if (!heart || typeof heart.ready !== "function" || typeof heart.prepare !== "function") {
      setStatus("error", 0, "Heart engine is not loaded. Tap Retry.");
      return Promise.resolve(false);
    }
    return checkReady().then(function (cached) {
      if (cached) {
        setStatus("ready", 1, "Heart voice ready");
        return true;
      }
      if (isOffline()) {
        setStatus(
          "error",
          0,
          "Heart voice is not saved on this device yet. Connect to the internet, then tap Retry."
        );
        return false;
      }
      return runPrepareLocked();
    }).catch(function (err) {
      setStatus("error", snapshot.progress, friendlyError(err));
      return false;
    });
  }

  var HeartSetup = {
    ensure: function () {
      if (ownerMode === "child") return proxyCall("ensure");
      if (snapshot.state === "ready" && !ensurePromise) return Promise.resolve(true);
      if (ensurePromise) return ensurePromise;
      ensurePromise = runEnsure().then(
        function (ok) {
          if (!ok) ensurePromise = null;
          return !!ok;
        },
        function (err) {
          ensurePromise = null;
          setStatus("error", snapshot.progress, friendlyError(err));
          return false;
        }
      );
      return ensurePromise;
    },

    retry: function () {
      if (ownerMode === "child") return proxyCall("retry");
      if (shellFailed) registerOfflineWorker(true);
      if (snapshot.state === "loading" || snapshot.state === "checking") {
        return HeartSetup.ensure();
      }
      if (snapshot.state === "ready") return Promise.resolve(true);
      ensurePromise = null;
      return HeartSetup.ensure();
    },

    subscribe: function (handler) {
      if (typeof handler !== "function") return function () {};
      if (ownerMode === "child") return proxyCall("subscribe", handler);
      listeners.push(handler);
      try {
        handler(copyStatus(snapshot));
      } catch (e) {}
      return function () {
        listeners = listeners.filter(function (fn) {
          return fn !== handler;
        });
      };
    },
  };

  function becomeChild() {
    ownerMode = "child";
    global.HeartSetup = HeartSetup;
  }

  function becomeOwner() {
    ownerMode = "self";
    global.HeartSetup = HeartSetup;
  }

  function autostart() {
    if (autoStarted) return;
    autoStarted = true;
    if (ownerMode === "child") return;
    bindOnlineRetry();
    registerOfflineWorker();
    renderChip();
    HeartSetup.ensure();
  }

  function onDomReady(fn) {
    var doc = global.document;
    if (!doc) {
      fn();
      return;
    }
    if (doc.readyState === "loading") {
      doc.addEventListener("DOMContentLoaded", fn);
    } else {
      fn();
    }
  }

  function boot() {
    if (isChildOfHub()) {
      becomeChild();
      onDomReady(autostart);
      return;
    }
    becomeOwner();
    bindOnlineRetry();
    onDomReady(autostart);
  }

  boot();
})(typeof window !== "undefined" ? window : self);
