/* Karson reader web shell. Scope is this folder only. */
"use strict";

var CACHE_PREFIX = "karson-reader-shell-";
var CACHE_NAME = CACHE_PREFIX + "v2";

function readerRoot() {
  return new URL("./", self.location.href);
}

function indexHref() {
  return new URL("index.html", readerRoot()).href;
}

function dataHref() {
  return new URL("book-data.js", readerRoot()).href;
}

function cacheKeyFor(url) {
  var parsed;
  try {
    parsed = new URL(url, self.location.href);
  } catch (e) {
    return "";
  }
  if (parsed.origin !== self.location.origin) return "";
  var rootPath = readerRoot().pathname;
  var path = parsed.pathname;
  if (path === rootPath || path === rootPath.replace(/\/$/, "") || path === rootPath + "index.html") {
    return indexHref();
  }
  if (path === rootPath + "book-data.js") {
    return dataHref();
  }
  return "";
}

function isHandledRequest(request) {
  if (!request || request.method !== "GET") return false;
  return !!cacheKeyFor(request.url);
}

function putIfValid(cache, key, response) {
  if (!response || response.status !== 200) return Promise.resolve();
  return cache.put(key, response.clone());
}

function precache() {
  return caches.open(CACHE_NAME).then(function (cache) {
    var urls = [indexHref(), dataHref()];
    return Promise.all(urls.map(function (href) {
      return fetch(href, { cache: "reload" }).then(function (res) {
        return putIfValid(cache, href, res);
      }).catch(function () {});
    }));
  });
}

function networkFirst(request) {
  var key = cacheKeyFor(request.url);
  return caches.open(CACHE_NAME).then(function (cache) {
    return fetch(request).then(function (fresh) {
      if (fresh && fresh.status === 200) {
        return cache.put(key, fresh.clone()).then(function () {
          return fresh;
        });
      }
      return cache.match(key).then(function (cached) {
        return cached || fresh;
      });
    }).catch(function () {
      return cache.match(key).then(function (cached) {
        if (cached) return cached;
        return Promise.reject(new Error("offline"));
      });
    });
  });
}

self.addEventListener("install", function (event) {
  event.waitUntil(precache().then(function () {
    return self.skipWaiting();
  }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (key) {
      if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) {
        return caches.delete(key);
      }
      return Promise.resolve();
    }));
  }).then(function () {
    return self.clients.claim();
  }));
});

self.addEventListener("fetch", function (event) {
  if (!isHandledRequest(event.request)) return;
  event.respondWith(networkFirst(event.request));
});
