/* Karson Learn offline shell. Registration is owned by setup.js
 * with scope ./Karson_Learn.html — never broader. */
"use strict";

var CACHE_PREFIX = "karson-heart-shell-";
var CACHE_NAME = CACHE_PREFIX + "v2";
var PAGE_MARKERS = ["Karson_Learn", 'id="app-frame"', "family/hx-shared-sync.js"];
var HEART_DIR = "alpha-heart/";
var HEART_UI_FILES = ["ui.js", "ui.css", "assets.json"];
var HEART_REQUIRED_FILES = [
  "client.js",
  "worker.js",
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm.part0",
  "ort-wasm-simd-threaded.jsep.wasm.part1",
  "runtime-sw.js",
];
var HEART_OPTIONAL_FILES = ["setup.js", "karson.js"];
var ROOT_REQUIRED_FILES = ["karson-refresh.js", "family/hx-shared-sync.js"];
var ROOT_OPTIONAL_FILES = ["karson.js", "karson-release.json"];
var RUNTIME_EXT = /\.(?:js|mjs|css|json|wasm|map)$/i;
var WASM_PART_EXT = /\.wasm\.part\d+$/i;
var WEIGHT_EXT = /\.(?:onnx|ort|bin|pb|gguf|safetensors|data)$/i;
var BLOCKED_PATH = /(?:supabase|huggingface|hf\.co|credential|secret|token|\.env)/i;
var BLOCKED_HOST = /(?:^|\.)(?:supabase\.co|huggingface\.co|hf\.co)$/i;
var UNRELATED_PATH =
  /(?:^|\/)(?:word-adventure|karson-reader|games|star-egg-cantonese|Pokemon|Alpha_Learn\.html|index\.html)(?:\/|$)/i;
var MAX_STATIC_BYTES = 20 * 1024 * 1024;
var MAX_WASM_BYTES = 25 * 1024 * 1024;

function swBase() {
  return new URL("./", self.location.href);
}

function karsonDocUrl() {
  return new URL("Karson_Learn.html", swBase());
}

function heartBaseUrl() {
  return new URL(HEART_DIR, swBase());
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

function isKarsonDocumentUrl(url) {
  if (!sameOrigin(url)) return false;
  return pathnameOf(url) === karsonDocUrl().pathname;
}

function stripSearch(url) {
  var u = parsedUrl(url);
  u.search = "";
  u.hash = "";
  return u.href;
}

function isSafeLocalPath(pathname) {
  if (!pathname || pathname.indexOf("..") !== -1) return false;
  if (BLOCKED_PATH.test(pathname)) return false;
  return true;
}

function isUnrelatedPath(pathname) {
  return UNRELATED_PATH.test(pathname);
}

function isWasmLikePath(pathname) {
  return /\.wasm$/i.test(pathname) || WASM_PART_EXT.test(pathname);
}

function isJsLikePath(pathname) {
  return /\.m?js$/i.test(pathname);
}

function isHeartRuntimePath(pathname) {
  var heartPath = heartBaseUrl().pathname;
  if (pathname.indexOf(heartPath) !== 0) return false;
  if (!isSafeLocalPath(pathname)) return false;
  var rest = pathname.slice(heartPath.length);
  if (!rest || rest.indexOf("/") !== -1) return false;
  if (WEIGHT_EXT.test(rest)) return false;
  return RUNTIME_EXT.test(rest) || WASM_PART_EXT.test(rest);
}

function isFamilySyncScript(pathname) {
  var expected = new URL("family/hx-shared-sync.js", swBase()).pathname;
  return pathname === expected;
}

function isKarsonRefreshScript(pathname) {
  return pathname === new URL("karson-refresh.js", swBase()).pathname;
}

function isKarsonReleaseJson(pathname) {
  return pathname === new URL("karson-release.json", swBase()).pathname;
}

function isRootKarsonJs(pathname) {
  return pathname === new URL("karson.js", swBase()).pathname;
}

function isKarsonSupportPath(pathname) {
  if (!isSafeLocalPath(pathname) || isUnrelatedPath(pathname)) return false;
  if (isFamilySyncScript(pathname)) return true;
  if (isKarsonRefreshScript(pathname)) return true;
  if (isKarsonReleaseJson(pathname)) return true;
  if (isRootKarsonJs(pathname)) return true;
  if (isHeartRuntimePath(pathname)) return true;
  return false;
}

function contentTypeOf(response) {
  return String((response && response.headers && response.headers.get("content-type")) || "").toLowerCase();
}

function isHtmlResponse(response) {
  return contentTypeOf(response).indexOf("text/html") !== -1;
}

function isJavaScriptMime(ct) {
  if (!ct) return true;
  return (
    ct.indexOf("javascript") !== -1 ||
    ct.indexOf("ecmascript") !== -1 ||
    ct.indexOf("text/plain") !== -1
  );
}

function isWasmMime(ct) {
  if (!ct) return true;
  return ct.indexOf("wasm") !== -1 || ct.indexOf("octet-stream") !== -1;
}

function isGoodStaticResponse(requestUrl, response) {
  if (!response || response.status !== 200) return false;
  if (response.type && response.type !== "basic" && response.type !== "default") return false;
  var path = pathnameOf(requestUrl);
  if (!sameOrigin(requestUrl) || !isSafeLocalPath(path)) return false;
  if (!isKarsonSupportPath(path) && !isKarsonDocumentUrl(requestUrl)) return false;
  var ct = contentTypeOf(response);
  if (isHtmlResponse(response) && !/\.html?$/i.test(path)) return false;
  if (isJsLikePath(path) && !isJavaScriptMime(ct)) return false;
  if (/\.css$/i.test(path) && ct && ct.indexOf("text/css") === -1 && ct.indexOf("text/plain") === -1) {
    return false;
  }
  if (/\.json$/i.test(path) && ct && ct.indexOf("json") === -1 && ct.indexOf("text/plain") === -1) {
    return false;
  }
  if (isWasmLikePath(path) && !isWasmMime(ct)) return false;
  var len = Number(response.headers && response.headers.get("content-length"));
  if (len > 0) {
    if (isWasmLikePath(path)) {
      if (len > MAX_WASM_BYTES) return false;
    } else if (len > MAX_STATIC_BYTES) {
      return false;
    }
  }
  return true;
}

function markersPresent(text) {
  if (!text) return false;
  for (var i = 0; i < PAGE_MARKERS.length; i++) {
    if (text.indexOf(PAGE_MARKERS[i]) === -1) return false;
  }
  return true;
}

async function isGoodKarsonSnapshot(response) {
  if (!response || response.status !== 200) return false;
  if (!isHtmlResponse(response)) return false;
  try {
    var text = await response.clone().text();
    return markersPresent(text);
  } catch (e) {
    return false;
  }
}

function extractSameOriginSupport(html) {
  var found = [];
  var seen = {};
  var re = /<(?:script|link)\b[^>]+(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  var match;
  while ((match = re.exec(html))) {
    var raw = match[1];
    if (!raw || /^(?:https?:|data:|blob:|\/\/)/i.test(raw)) continue;
    var resolved;
    try {
      resolved = new URL(raw, karsonDocUrl());
    } catch (e) {
      continue;
    }
    if (resolved.origin !== self.location.origin) continue;
    if (!isSafeLocalPath(resolved.pathname)) continue;
    if (/\.html?$/i.test(resolved.pathname)) continue;
    if (!isKarsonSupportPath(resolved.pathname)) continue;
    var key = stripSearch(resolved.href);
    if (seen[key]) continue;
    seen[key] = true;
    found.push(key);
  }
  return found;
}

function resolveHeartFile(name) {
  if (!name || typeof name !== "string") return null;
  var trimmed = name.trim().replace(/\\/g, "/");
  if (!trimmed || trimmed.indexOf("..") !== -1) return null;
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(trimmed)) return null;
  if (BLOCKED_PATH.test(trimmed) || BLOCKED_HOST.test(trimmed)) return null;
  if (trimmed.charAt(0) === "/") trimmed = trimmed.replace(/^\/+/, "");
  if (trimmed.indexOf(HEART_DIR) === 0) trimmed = trimmed.slice(HEART_DIR.length);
  if (!trimmed || trimmed.indexOf("/") !== -1) return null;
  if (WEIGHT_EXT.test(trimmed)) return null;
  var url = new URL(trimmed, heartBaseUrl());
  if (url.origin !== self.location.origin) return null;
  if (
    !isHeartRuntimePath(url.pathname) &&
    HEART_UI_FILES.indexOf(trimmed) === -1 &&
    HEART_OPTIONAL_FILES.indexOf(trimmed) === -1
  ) {
    return null;
  }
  return stripSearch(url.href);
}

async function openShellCache() {
  return caches.open(CACHE_NAME);
}

async function cacheHas(cache, url) {
  var hit = await cache.match(stripSearch(url), { ignoreSearch: true });
  return !!hit;
}

async function putIfGoodStatic(cache, url, response) {
  if (!isGoodStaticResponse(url, response)) return false;
  await cache.put(stripSearch(url), response.clone());
  return true;
}

async function fetchAndCacheStatic(cache, url) {
  try {
    var response = await fetch(url, { cache: "reload", credentials: "same-origin" });
    var stored = await putIfGoodStatic(cache, url, response);
    return stored ? response : null;
  } catch (e) {
    return null;
  }
}

async function snapshotKarsonDocument(cache) {
  var url = karsonDocUrl().href;
  try {
    var response = await fetch(url, { cache: "reload", credentials: "same-origin" });
    if (!(await isGoodKarsonSnapshot(response))) return null;
    await cache.put(stripSearch(url), response.clone());
    return response;
  } catch (e) {
    return null;
  }
}

function requiredShellUrls(manifestFiles) {
  var urls = [];
  var seen = {};
  function add(url) {
    var key = stripSearch(url);
    if (seen[key]) return;
    seen[key] = true;
    urls.push(key);
  }
  var i;
  add(karsonDocUrl().href);
  for (i = 0; i < ROOT_REQUIRED_FILES.length; i++) {
    add(new URL(ROOT_REQUIRED_FILES[i], swBase()).href);
  }
  add(new URL("assets.json", heartBaseUrl()).href);
  for (i = 0; i < HEART_REQUIRED_FILES.length; i++) {
    add(new URL(HEART_REQUIRED_FILES[i], heartBaseUrl()).href);
  }
  for (i = 0; i < (manifestFiles || []).length; i++) add(manifestFiles[i]);
  return urls;
}

function optionalShellUrls() {
  var urls = [];
  var i;
  for (i = 0; i < HEART_UI_FILES.length; i++) {
    if (HEART_UI_FILES[i] === "assets.json") continue;
    urls.push(new URL(HEART_UI_FILES[i], heartBaseUrl()).href);
  }
  for (i = 0; i < HEART_OPTIONAL_FILES.length; i++) {
    urls.push(new URL(HEART_OPTIONAL_FILES[i], heartBaseUrl()).href);
  }
  for (i = 0; i < ROOT_OPTIONAL_FILES.length; i++) {
    urls.push(new URL(ROOT_OPTIONAL_FILES[i], swBase()).href);
  }
  return urls;
}

async function readManifestFiles(cache) {
  var manifestUrl = new URL("assets.json", heartBaseUrl()).href;
  var response = null;
  try {
    response = await fetch(manifestUrl, { cache: "reload", credentials: "same-origin" });
    if (response && response.status === 200) {
      await putIfGoodStatic(cache, manifestUrl, response);
    }
  } catch (e) {
    response = await cache.match(stripSearch(manifestUrl));
  }
  if (!response) return [];
  try {
    var data = await response.clone().json();
    var list = data && Array.isArray(data.files) ? data.files : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var resolved = resolveHeartFile(list[i]);
      if (resolved) out.push(resolved);
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function assertRequiredCached(cache, urls) {
  var missing = [];
  for (var i = 0; i < urls.length; i++) {
    if (!(await cacheHas(cache, urls[i]))) missing.push(pathnameOf(urls[i]));
  }
  if (missing.length) {
    throw new Error("Karson Heart shell missing required files: " + missing.join(", "));
  }
}

async function precacheShell() {
  var cache = await openShellCache();
  var snapshot = await snapshotKarsonDocument(cache);
  if (!snapshot) {
    throw new Error("Karson Heart shell could not snapshot Karson_Learn.html");
  }
  var urls = [];
  var i;
  for (i = 0; i < ROOT_REQUIRED_FILES.length; i++) {
    urls.push(new URL(ROOT_REQUIRED_FILES[i], swBase()).href);
  }
  urls.push(new URL("assets.json", heartBaseUrl()).href);
  for (i = 0; i < HEART_REQUIRED_FILES.length; i++) {
    urls.push(new URL(HEART_REQUIRED_FILES[i], heartBaseUrl()).href);
  }
  var optional = optionalShellUrls();
  for (i = 0; i < optional.length; i++) urls.push(optional[i]);
  try {
    var html = await snapshot.clone().text();
    var extras = extractSameOriginSupport(html);
    for (i = 0; i < extras.length; i++) urls.push(extras[i]);
  } catch (e) {}
  var manifestFiles = await readManifestFiles(cache);
  if (!manifestFiles.length) {
    throw new Error("Karson Heart shell could not read runtime manifest");
  }
  for (i = 0; i < manifestFiles.length; i++) urls.push(manifestFiles[i]);
  var seen = {};
  for (i = 0; i < urls.length; i++) {
    var key = stripSearch(urls[i]);
    if (seen[key]) continue;
    seen[key] = true;
    if (isKarsonDocumentUrl(key)) continue;
    if (!sameOrigin(key) || !isSafeLocalPath(pathnameOf(key))) continue;
    if (!isKarsonSupportPath(pathnameOf(key))) continue;
    await fetchAndCacheStatic(cache, key);
  }
  await assertRequiredCached(cache, requiredShellUrls(manifestFiles));
}

async function matchCached(request) {
  var cache = await openShellCache();
  var url = typeof request === "string" ? request : request.url;
  var hit = await cache.match(stripSearch(url), { ignoreSearch: true });
  if (hit) return hit;
  return cache.match(request, { ignoreSearch: true });
}

async function networkFirstDocument(request) {
  var cache = await openShellCache();
  try {
    var fresh = await fetch(request);
    if (await isGoodKarsonSnapshot(fresh)) {
      await cache.put(stripSearch(karsonDocUrl().href), fresh.clone());
      return fresh;
    }
    var cachedBadNet = await matchCached(karsonDocUrl().href);
    return cachedBadNet || fresh;
  } catch (e) {
    var cached = await matchCached(karsonDocUrl().href);
    if (cached) return cached;
    throw e;
  }
}

async function networkFirstStatic(request) {
  var cache = await openShellCache();
  try {
    var fresh = await fetch(request);
    await putIfGoodStatic(cache, request.url, fresh);
    if (pathnameOf(request.url) === new URL("assets.json", heartBaseUrl()).pathname && fresh && fresh.status === 200) {
      try {
        var data = await fresh.clone().json();
        var list = data && Array.isArray(data.files) ? data.files : [];
        for (var i = 0; i < list.length; i++) {
          var resolved = resolveHeartFile(list[i]);
          if (resolved) fetchAndCacheStatic(cache, resolved);
        }
      } catch (e) {}
    }
    if (fresh && fresh.status === 200) return fresh;
    var cachedBad = await matchCached(request);
    return cachedBad || fresh;
  } catch (e) {
    var cached = await matchCached(request);
    if (cached) return cached;
    throw e;
  }
}

function shouldHandle(request) {
  if (!request || request.method !== "GET") return false;
  if (!sameOrigin(request.url)) return false;
  var path = pathnameOf(request.url);
  if (!isSafeLocalPath(path)) return false;
  if (isUnrelatedPath(path)) return false;
  if (isKarsonDocumentUrl(request.url)) return true;
  if (isKarsonSupportPath(path)) return true;
  return false;
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    precacheShell().then(function () {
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
  if (!shouldHandle(request)) return;
  if (isKarsonDocumentUrl(request.url)) {
    event.respondWith(networkFirstDocument(request));
    return;
  }
  event.respondWith(networkFirstStatic(request));
});
