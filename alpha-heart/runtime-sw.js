/* Heart runtime service worker. Scope is /alpha-heart/ only.
 * Serves exact runtime files. Does not cache model weights, Hugging Face, or Supabase. */
"use strict";

var CACHE_PREFIX = "alpha-heart-runtime-";
var CACHE_NAME = CACHE_PREFIX + "v1";
var RUNTIME_FILES = [
  "runtime-sw.js",
  "client.js",
  "setup.js",
  "karson.js",
  "ui.js",
  "ui.css",
  "assets.json",
  "worker.js",
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm.part0",
  "ort-wasm-simd-threaded.jsep.wasm.part1",
];
var REQUIRED_FILES = [
  "worker.js",
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm.part0",
  "ort-wasm-simd-threaded.jsep.wasm.part1",
];
var BLOCKED_PATH = /(?:supabase|huggingface|hf\.co|credential|secret|token|\.env)/i;
var BLOCKED_HOST = /(?:^|\.)(?:supabase\.co|huggingface\.co|hf\.co)$/i;
var MAX_STATIC_BYTES = 20 * 1024 * 1024;
var MAX_WASM_BYTES = 25 * 1024 * 1024;

function swBase() {
  return new URL("./", self.location.href);
}

function parsedUrl(url) {
  return new URL(url, swBase());
}

function sameOrigin(url) {
  try {
    var parsed = parsedUrl(url);
    if (parsed.origin !== self.location.origin) return false;
    if (BLOCKED_HOST.test(parsed.hostname)) return false;
    return true;
  } catch (e) {
    return false;
  }
}

function pathnameOf(url) {
  return parsedUrl(url).pathname;
}

function stripSearch(url) {
  var u = parsedUrl(url);
  u.search = "";
  u.hash = "";
  return u.href;
}

function fileNameOf(pathname) {
  var base = swBase().pathname;
  if (pathname.indexOf(base) !== 0) return "";
  var rest = pathname.slice(base.length);
  if (!rest || rest.indexOf("/") !== -1 || rest.indexOf("..") !== -1) return "";
  return rest;
}

function isExactRuntimeFile(url) {
  if (!sameOrigin(url)) return false;
  var path = pathnameOf(url);
  if (!path || path.indexOf("..") !== -1 || BLOCKED_PATH.test(path)) return false;
  return RUNTIME_FILES.indexOf(fileNameOf(path)) !== -1;
}

function contentTypeOf(response) {
  return String((response && response.headers && response.headers.get("content-type")) || "").toLowerCase();
}

function isJavaScriptMime(ct) {
  if (!ct) return true;
  return ct.indexOf("javascript") !== -1 || ct.indexOf("ecmascript") !== -1 || ct.indexOf("text/plain") !== -1;
}

function isWasmLike(name) {
  return /\.wasm$/i.test(name) || /\.wasm\.part\d+$/i.test(name);
}

function isGoodResponse(requestUrl, response) {
  if (!response || response.status !== 200) return false;
  if (response.type && response.type !== "basic" && response.type !== "default") return false;
  if (!isExactRuntimeFile(requestUrl)) return false;
  var name = fileNameOf(pathnameOf(requestUrl));
  var ct = contentTypeOf(response);
  if (ct.indexOf("text/html") !== -1) return false;
  if (/\.m?js$/i.test(name) && !isJavaScriptMime(ct)) return false;
  if (/\.css$/i.test(name) && ct && ct.indexOf("text/css") === -1 && ct.indexOf("text/plain") === -1) return false;
  if (/\.json$/i.test(name) && ct && ct.indexOf("json") === -1 && ct.indexOf("text/plain") === -1) return false;
  if (isWasmLike(name) && ct && ct.indexOf("wasm") === -1 && ct.indexOf("octet-stream") === -1) return false;
  var len = Number(response.headers && response.headers.get("content-length"));
  if (len > 0) {
    if (isWasmLike(name)) {
      if (len > MAX_WASM_BYTES) return false;
    } else if (len > MAX_STATIC_BYTES) {
      return false;
    }
  }
  return true;
}

function withRuntimeHeaders(name, response) {
  var headers = new Headers(response.headers);
  if (/\.mjs$/i.test(name) || /\.js$/i.test(name)) {
    headers.set("Content-Type", "text/javascript; charset=utf-8");
  } else if (/\.wasm\.part\d+$/i.test(name)) {
    headers.set("Content-Type", "application/octet-stream");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: headers,
  });
}

async function openCache() {
  return caches.open(CACHE_NAME);
}

async function putIfGood(cache, url, response) {
  if (!isGoodResponse(url, response)) return false;
  var name = fileNameOf(pathnameOf(url));
  await cache.put(stripSearch(url), withRuntimeHeaders(name, response.clone()));
  return true;
}

async function precacheRuntime() {
  var cache = await openCache();
  var missing = [];
  for (var i = 0; i < RUNTIME_FILES.length; i++) {
    var url = new URL(RUNTIME_FILES[i], swBase()).href;
    try {
      var response = await fetch(url, { cache: "reload", credentials: "same-origin" });
      var stored = await putIfGood(cache, url, response);
      if (!stored && REQUIRED_FILES.indexOf(RUNTIME_FILES[i]) !== -1) missing.push(RUNTIME_FILES[i]);
    } catch (e) {
      if (REQUIRED_FILES.indexOf(RUNTIME_FILES[i]) !== -1) missing.push(RUNTIME_FILES[i]);
    }
  }
  if (missing.length) {
    throw new Error("Heart runtime SW missing required files: " + missing.join(", "));
  }
}

async function matchCached(request) {
  var cache = await openCache();
  var url = typeof request === "string" ? request : request.url;
  var hit = await cache.match(stripSearch(url), { ignoreSearch: true });
  if (hit) return hit;
  return cache.match(request, { ignoreSearch: true });
}

async function networkFirst(request) {
  var cache = await openCache();
  try {
    var fresh = await fetch(request);
    await putIfGood(cache, request.url, fresh);
    if (fresh && fresh.status === 200) {
      return withRuntimeHeaders(fileNameOf(pathnameOf(request.url)), fresh);
    }
    var cachedBad = await matchCached(request);
    return cachedBad || fresh;
  } catch (e) {
    var cached = await matchCached(request);
    if (cached) return cached;
    throw e;
  }
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    precacheRuntime().then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return Promise.resolve(false);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (!request || request.method !== "GET") return;
  if (!isExactRuntimeFile(request.url)) return;
  event.respondWith(networkFirst(request));
});
