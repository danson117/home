/* Karson Learn auto-refresh. Tiny same-origin checks only; no UI. */
(function (root) {
  "use strict";

  var doc = root.document;
  if (!doc) return;

  var script = doc.currentScript || doc.querySelector("script[data-karson-page][src*='karson-refresh']");
  if (!script) return;

  var PAGE = String(script.getAttribute("data-karson-page") || "");
  var LOADED = String(script.getAttribute("data-karson-release") || "");
  var BUST = "_kr";
  var COOL_KEY = "karson-refresh:cool";
  var COOL_MS = 20000;
  var DEBOUNCE_MS = 350;
  var SAFE_RETRY_MS = 500;
  var HERO_WAIT_MS = 120;

  var inflight = false;
  var debounceTimer = 0;
  var retryTimer = 0;
  var heroWaitTimer = 0;
  var pending = false;
  var confirmed = false;
  var loadedEtag = "";
  var seeded = false;
  var lastHero = null;
  var mapTouchedAt = 0;
  var coolAt = 0;

  function now() {
    return Date.now();
  }

  function offline() {
    return typeof root.navigator !== "undefined" && root.navigator.onLine === false;
  }

  function validRelease(v) {
    return /^\d+(?:\.\d+)+$/.test(String(v || ""));
  }

  function newerRelease(remote, loaded) {
    if (!validRelease(remote) || !validRelease(loaded)) return false;
    var a = String(remote).split(".");
    var b = String(loaded).split(".");
    var n = Math.max(a.length, b.length);
    var i, x, y;
    for (i = 0; i < n; i++) {
      x = Number(a[i] || 0);
      y = Number(b[i] || 0);
      if (x > y) return true;
      if (x < y) return false;
    }
    return false;
  }

  function originOk(url) {
    try {
      return new URL(url, root.location.href).origin === root.location.origin;
    } catch (e) {
      return false;
    }
  }

  function markerUrl() {
    var src = script.getAttribute("src") || script.src || "./karson-refresh.js";
    try {
      return new URL("karson-release.json", new URL(src, root.location.href)).href;
    } catch (e) {
      return "";
    }
  }

  function canonicalHref() {
    try {
      var u = new URL(root.location.href);
      u.search = "";
      u.hash = "";
      return u.href;
    } catch (e) {
      return "";
    }
  }

  function seedCoolFromBust() {
    try {
      var u = new URL(root.location.href);
      if (!u.searchParams.has(BUST)) return;
      var t = Number(u.searchParams.get(BUST));
      coolAt = t && isFinite(t) ? t : now();
    } catch (e) {}
  }

  function stripBust() {
    try {
      var u = new URL(root.location.href);
      if (!u.searchParams.has(BUST)) return;
      u.searchParams.delete(BUST);
      var next = u.pathname + (u.searchParams.toString() ? "?" + u.searchParams.toString() : "") + u.hash;
      if (root.history && typeof root.history.replaceState === "function") {
        root.history.replaceState(root.history.state, "", next);
      }
    } catch (e) {}
  }

  function storeGet() {
    try {
      var store = root.sessionStorage;
      return store ? store.getItem(COOL_KEY) : null;
    } catch (e) {
      return null;
    }
  }

  function storeSet(v) {
    try {
      var store = root.sessionStorage;
      if (store) store.setItem(COOL_KEY, v);
    } catch (e) {}
  }

  function cooling() {
    if (coolAt && now() - coolAt < COOL_MS) return true;
    try {
      var t = Number(storeGet());
      return t && now() - t < COOL_MS;
    } catch (e) {
      return false;
    }
  }

  function markCool() {
    coolAt = now();
    storeSet(String(coolAt));
  }

  function hidden() {
    return !!doc.hidden;
  }

  function classOn(el, name) {
    return !!(el && el.classList && el.classList.contains(name));
  }

  function elShown(el) {
    if (!el || el.hidden) return false;
    if (classOn(el, "hidden")) return false;
    if (el.getAttribute && el.getAttribute("aria-hidden") === "true") return false;
    return true;
  }

  function maskOpen(el) {
    if (!el) return false;
    if (classOn(el, "show") || classOn(el, "rr-on") || classOn(el, "pz-on") || classOn(el, "enc-on")) return true;
    if (el.id === "careModal" || el.id === "choose39Mask" || classOn(el, "enc-prof")) return elShown(el);
    return false;
  }

  function editableBusy(d) {
    if (!d) return false;
    var active = d.activeElement;
    if (active) {
      var tag = String(active.tagName || "").toLowerCase();
      if (tag === "textarea" || tag === "input" || active.isContentEditable) return true;
    }
    var nodes = d.querySelectorAll ? d.querySelectorAll("input, textarea, [contenteditable='true']") : [];
    var i, n, tag2, val;
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i];
      tag2 = String(n.tagName || "").toLowerCase();
      if (n.isContentEditable || tag2 === "textarea") {
        val = n.isContentEditable ? String(n.textContent || "") : String(n.value || "");
        if (d.activeElement === n && val) return true;
      } else if (tag2 === "input") {
        var type = String(n.type || "text").toLowerCase();
        if (type === "hidden" || type === "button" || type === "submit" || type === "checkbox" || type === "radio" || type === "file") continue;
        if (d.activeElement === n) return true;
      }
    }
    return false;
  }

  function homeFrameBusy(d) {
    if (!d) return false;
    if (editableBusy(d)) return true;
    var quiz = d.getElementById && d.getElementById("game-screen");
    if (quiz && !classOn(quiz, "hidden")) return true;
    var viewQuiz = d.getElementById && d.getElementById("view-quiz");
    if (viewQuiz && classOn(viewQuiz, "is-active")) return true;
    if (viewQuiz && !viewQuiz.hidden && d.getElementById("quiz-options")) return true;
    var kinLearn = d.getElementById && d.getElementById("view-learn");
    if (kinLearn && !kinLearn.hidden) return true;
    var kinMatch = d.getElementById && d.getElementById("view-match");
    if (kinMatch && !kinMatch.hidden) return true;
    var sheet = d.getElementById && d.getElementById("sheet");
    if (sheet && !sheet.hidden) return true;
    var reader = d.getElementById && d.getElementById("theme-reader");
    if (reader && classOn(reader, "active")) return true;
    var dialogs = d.querySelectorAll ? d.querySelectorAll("[aria-modal='true']") : [];
    var i;
    for (i = 0; i < dialogs.length; i++) {
      if (elShown(dialogs[i]) && !dialogs[i].hidden) return true;
    }
    return false;
  }

  function walkFrames(startDoc) {
    var queue = [startDoc];
    var seen = 0;
    while (queue.length && seen < 8) {
      var d = queue.shift();
      seen += 1;
      if (!d) continue;
      if (d !== doc && homeFrameBusy(d)) return true;
      var frames = d.querySelectorAll ? d.querySelectorAll("iframe") : [];
      var i, child;
      for (i = 0; i < frames.length; i++) {
        try {
          child = frames[i].contentDocument;
        } catch (e) {
          child = null;
        }
        if (child) queue.push(child);
      }
    }
    return false;
  }

  function readHero() {
    try {
      if (root.World && typeof root.World.debug === "function") {
        var info = root.World.debug();
        return info && info.hero ? info.hero : null;
      }
    } catch (e) {}
    return null;
  }

  function gameMoving() {
    var hero = readHero();
    if (hero && lastHero && (hero.x !== lastHero.x || hero.y !== lastHero.y)) {
      lastHero = { x: hero.x, y: hero.y };
      return true;
    }
    if (hero) lastHero = { x: hero.x, y: hero.y };
    if (mapTouchedAt && now() - mapTouchedAt < 1200) return true;
    return false;
  }

  function peekHero() {
    var hero = readHero();
    if (hero) lastHero = { x: hero.x, y: hero.y };
  }

  function gameBusy() {
    var ids = ["askMask", "missMask", "winMask", "mapMask", "celeMask", "reset37Mask"];
    var i, el;
    for (i = 0; i < ids.length; i++) {
      el = doc.getElementById(ids[i]);
      if (maskOpen(el)) return true;
    }
    if (maskOpen(doc.getElementById("careModal"))) return true;
    if (maskOpen(doc.getElementById("choose39Mask"))) return true;
    if (maskOpen(doc.getElementById("rrRareModal"))) return true;
    if (maskOpen(doc.getElementById("pzPrizeModal"))) return true;
    if (doc.querySelector && doc.querySelector(".enc-prof")) return true;
    if (doc.querySelector && doc.querySelector(".mask.show, .rr-on, .pz-on, #askMask.enc-on")) return true;
    if (gameMoving()) return true;
    return false;
  }

  function homeBusy() {
    var dictate = doc.getElementById("dictate");
    if (dictate && (classOn(dictate, "open") || !dictate.hidden)) return true;
    if (editableBusy(doc)) return true;
    if (walkFrames(doc)) return true;
    return false;
  }

  function isSafe() {
    if (hidden()) return false;
    if (PAGE === "game") return !gameBusy();
    return !homeBusy();
  }

  function bustUrl() {
    var u = new URL(root.location.href);
    u.searchParams.set(BUST, String(now()));
    return u.href;
  }

  function stopRetry() {
    if (!retryTimer) return;
    root.clearTimeout(retryTimer);
    retryTimer = 0;
  }

  function reloadOnce() {
    if (cooling()) return;
    if (offline()) {
      pending = true;
      stopRetry();
      return;
    }
    if (!confirmed) return;
    if (!isSafe()) {
      pending = true;
      scheduleSafeRetry();
      return;
    }
    pending = false;
    confirmed = false;
    markCool();
    try {
      root.location.replace(bustUrl());
    } catch (e) {}
  }

  function scheduleSafeRetry() {
    if (retryTimer) return;
    if (offline() || hidden()) return;
    retryTimer = root.setTimeout(function () {
      retryTimer = 0;
      if (!pending) return;
      if (offline() || hidden()) return;
      if (!isSafe()) {
        scheduleSafeRetry();
        return;
      }
      reloadOnce();
    }, SAFE_RETRY_MS);
  }

  function queueReload() {
    if (PAGE === "game" && readHero()) {
      if (heroWaitTimer) return;
      peekHero();
      heroWaitTimer = root.setTimeout(function () {
        heroWaitTimer = 0;
        reloadOnce();
      }, HERO_WAIT_MS);
      return;
    }
    reloadOnce();
  }

  function readEtag(res) {
    if (!res || !res.headers || typeof res.headers.get !== "function") return "";
    return String(res.headers.get("etag") || res.headers.get("ETag") || "").trim();
  }

  function fetchJson(url) {
    return root.fetch(url, { cache: "no-store", credentials: "same-origin" }).then(function (res) {
      if (!res || !res.ok) return { ok: false, data: null };
      return res.json().then(function (data) {
        return { ok: true, data: data };
      }, function () {
        return { ok: false, data: null };
      });
    }, function () {
      return { ok: false, data: null };
    });
  }

  function fetchHead(url) {
    return root.fetch(url, { method: "HEAD", cache: "no-store", credentials: "same-origin" }).then(function (res) {
      if (!res || !res.ok) return { ok: false, etag: "" };
      return { ok: true, etag: readEtag(res) };
    }, function () {
      return { ok: false, etag: "" };
    });
  }

  function applyCheck(remoteVer, etag, markerOk, headOk) {
    if (!markerOk && !headOk) return;
    var changed = false;
    if (markerOk && newerRelease(remoteVer, LOADED)) changed = true;
    if (headOk && etag) {
      if (seeded && loadedEtag && etag !== loadedEtag) changed = true;
      if (!seeded) loadedEtag = etag;
      seeded = true;
    }
    if (!changed) {
      if (markerOk && !newerRelease(remoteVer, LOADED) && (!seeded || (headOk && (!etag || etag === loadedEtag)))) {
        pending = false;
        confirmed = false;
      }
      return;
    }
    pending = true;
    confirmed = true;
    queueReload();
  }

  function checkNow() {
    if (inflight) return;
    if (offline()) return;
    var mark = markerUrl();
    var page = canonicalHref();
    if (!mark || !page || !originOk(mark) || !originOk(page)) return;
    inflight = true;
    peekHero();
    var remoteVer = "";
    var markerOk = false;
    fetchJson(mark).then(function (pack) {
      markerOk = !!(pack && pack.ok);
      if (markerOk && pack.data && pack.data.version != null) remoteVer = String(pack.data.version);
      return fetchHead(page);
    }).then(function (head) {
      inflight = false;
      applyCheck(remoteVer, head && head.etag, markerOk, !!(head && head.ok));
    }, function () {
      inflight = false;
    });
  }

  function scheduleCheck() {
    if (debounceTimer) root.clearTimeout(debounceTimer);
    debounceTimer = root.setTimeout(function () {
      debounceTimer = 0;
      checkNow();
    }, DEBOUNCE_MS);
  }

  function onVisible() {
    if (hidden()) return;
    if (offline()) {
      stopRetry();
      return;
    }
    scheduleCheck();
  }

  function onOnline() {
    scheduleCheck();
  }

  function bindMap() {
    if (PAGE !== "game") return;
    var map = doc.getElementById("map") || doc.getElementById("stage");
    if (!map || !map.addEventListener) return;
    var mark = function () {
      mapTouchedAt = now();
    };
    map.addEventListener("pointerdown", mark, true);
    map.addEventListener("touchstart", mark, true);
  }

  seedCoolFromBust();
  stripBust();
  bindMap();

  root.addEventListener("pageshow", function (ev) {
    if (ev && ev.persisted) onVisible();
    else scheduleCheck();
  });
  doc.addEventListener("visibilitychange", onVisible);
  root.addEventListener("focus", onVisible);
  root.addEventListener("online", onOnline);

  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", scheduleCheck);
  } else {
    scheduleCheck();
  }
})(typeof window !== "undefined" ? window : this);
