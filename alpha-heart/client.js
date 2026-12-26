/* Alpha Heart offline Kokoro engine. Classic script for Alpha_Learn iframe srcdoc. */
(function (global) {
  "use strict";

  var MODEL_REV = "1939ad2a8e416c0acfeecc08a694d14ef25f2231";
  var MODEL_BASE =
    "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/" + MODEL_REV + "/";
  var DB_NAME = "alpha-heart-kokoro";
  var DB_STORE = "files";
  var MAX_CHARS = 200;
  var FILES = [
    {
      key: "config.json",
      size: 44,
      sha256: "df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f",
    },
    {
      key: "tokenizer.json",
      size: 3497,
      sha256: "77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34",
    },
    {
      key: "tokenizer_config.json",
      size: 113,
      sha256: "be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20",
    },
    {
      key: "onnx/model_quantized.onnx",
      size: 92361116,
      sha256: "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478",
    },
    {
      key: "voices/af_heart.bin",
      size: 522240,
      sha256: "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b",
    },
  ];

  var scriptEl = document.currentScript;
  var scriptSrc =
    (scriptEl && scriptEl.src) ||
    (function () {
      var nodes = document.getElementsByTagName("script");
      for (var i = nodes.length - 1; i >= 0; i--) {
        var src = nodes[i].src || "";
        if (src.indexOf("alpha-heart/client.js") >= 0) return src;
      }
      return "";
    })();

  function engineBase() {
    if (!scriptSrc) {
      throw new Error("Heart engine cannot resolve alpha-heart/client.js URL");
    }
    return scriptSrc.replace(/client\.js(?:[?#].*)?$/, "");
  }

  function createHeartWorker() {
    var href = engineBase() + "worker.js";
    return Promise.resolve(new Worker(href));
  }

  function idbOpen() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error("IndexedDB open failed"));
      };
    });
  }

  function idbGet(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, "readonly");
        var req = tx.objectStore(DB_STORE).get(key);
        req.onsuccess = function () {
          resolve(req.result || null);
        };
        req.onerror = function () {
          reject(req.error || new Error("IndexedDB read failed"));
        };
      });
    });
  }

  function idbPut(key, value) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).put(value, key);
        tx.oncomplete = function () {
          resolve();
        };
        tx.onerror = function () {
          reject(tx.error || new Error("IndexedDB write failed"));
        };
      });
    });
  }

  function sha256Hex(buffer) {
    return crypto.subtle.digest("SHA-256", buffer).then(function (hash) {
      var bytes = new Uint8Array(hash);
      var out = "";
      for (var i = 0; i < bytes.length; i++) {
        out += (bytes[i] + 256).toString(16).slice(1);
      }
      return out;
    });
  }

  function fileOk(row, spec) {
    if (!row || !row.bytes) return Promise.resolve(false);
    var buf = row.bytes;
    var size = buf.byteLength != null ? buf.byteLength : buf.length;
    if (size !== spec.size) return Promise.resolve(false);
    return sha256Hex(buf).then(function (hex) {
      return hex === spec.sha256;
    });
  }

  function cacheComplete() {
    var chain = Promise.resolve(true);
    FILES.forEach(function (spec) {
      chain = chain.then(function (ok) {
        if (!ok) return false;
        return idbGet(spec.key).then(function (row) {
          return fileOk(row, spec);
        });
      });
    });
    return chain;
  }

  function downloadFile(spec, onBytes) {
    return fetch(MODEL_BASE + spec.key, { mode: "cors", credentials: "omit" }).then(function (res) {
      if (!res.ok) throw new Error("Heart download failed for " + spec.key + " (" + res.status + ")");
      if (!res.body || !res.body.getReader) {
        return res.arrayBuffer().then(function (buf) {
          onBytes(buf.byteLength, spec.size);
          return buf;
        });
      }
      var reader = res.body.getReader();
      var chunks = [];
      var received = 0;
      function pump() {
        return reader.read().then(function (part) {
          if (part.done) {
            var out = new Uint8Array(received);
            var offset = 0;
            for (var i = 0; i < chunks.length; i++) {
              out.set(chunks[i], offset);
              offset += chunks[i].length;
            }
            return out.buffer;
          }
          chunks.push(part.value);
          received += part.value.length;
          onBytes(received, spec.size);
          return pump();
        });
      }
      return pump();
    }).then(function (buf) {
      if (buf.byteLength !== spec.size) {
        throw new Error("Heart download size mismatch for " + spec.key);
      }
      return sha256Hex(buf).then(function (hex) {
        if (hex !== spec.sha256) throw new Error("Heart download hash mismatch for " + spec.key);
        return idbPut(spec.key, { bytes: buf, size: spec.size, sha256: spec.sha256 });
      });
    });
  }

  var worker = null;
  var workerReady = null;
  var loaded = false;
  var loadWait = null;
  var loadShared = null;
  var verifiedWeights = false;
  var synthSeq = 0;
  var synthGen = 0;
  var pending = {};
  var prepareAbort = null;

  function cancelledError() {
    return Object.assign(new Error("cancelled"), { name: "AbortError" });
  }

  function rejectAll(reason) {
    Object.keys(pending).forEach(function (id) {
      var job = pending[id];
      job.cancelled = true;
      job.reject(reason);
      delete pending[id];
    });
  }

  function rejectLoadWait(err) {
    var wait = loadWait;
    loadWait = null;
    if (wait) wait.reject(err);
  }

  function resetWorkerState(err) {
    loaded = false;
    loadShared = null;
    rejectLoadWait(err);
    rejectAll(err);
    if (worker) {
      try {
        worker.terminate();
      } catch (e) {}
    }
    worker = null;
    workerReady = null;
  }

  function markWeightsVerified(ok) {
    verifiedWeights = !!ok;
    return ok;
  }

  function canSkipWeightHash() {
    return verifiedWeights && loaded && !!worker;
  }

  function ensureWorker() {
    if (workerReady) return workerReady;
    var ready = createHeartWorker().then(function (created) {
      return new Promise(function (resolve, reject) {
        var settled = false;
        function failInit(err) {
          if (settled) {
            resetWorkerState(err);
            return;
          }
          settled = true;
          resetWorkerState(err);
          reject(err);
        }
        worker = created;
        worker.onerror = function (ev) {
          failInit(new Error(ev && ev.message ? ev.message : "Heart worker failed"));
        };
        worker.onmessage = function (ev) {
          var msg = ev.data || {};
          if (msg.type === "inited") {
            if (!settled) {
              settled = true;
              resolve(worker);
            }
            return;
          }
          if (msg.type === "loaded") {
            loaded = true;
            if (loadWait) {
              loadWait.resolve();
              loadWait = null;
            }
            return;
          }
          if (msg.type === "error") {
            loaded = false;
            loadShared = null;
            var loadErr = new Error(msg.message || "Heart model load failed");
            rejectLoadWait(loadErr);
            rejectAll(loadErr);
            return;
          }
          if (msg.type === "synth-ok" || msg.type === "synth-err") {
            var job = pending[msg.id];
            if (!job) return;
            delete pending[msg.id];
            if (job.cancelled || msg.cancelled) {
              job.reject(Object.assign(new Error("cancelled"), { name: "AbortError" }));
              return;
            }
            if (msg.type === "synth-err") {
              job.reject(new Error(msg.message || "Heart synthesis failed"));
              return;
            }
            job.resolve({ samples: msg.samples, sampleRate: msg.sampleRate });
          }
        };
        try {
          worker.postMessage({ type: "init", baseUrl: engineBase() });
        } catch (err) {
          failInit(err);
        }
      });
    });
    workerReady = ready.then(
      function (w) {
        return w;
      },
      function (err) {
        if (workerReady === wrapped) workerReady = null;
        throw err;
      }
    );
    var wrapped = workerReady;
    return wrapped;
  }

  function ensureLoaded() {
    if (loaded && worker) return Promise.resolve(worker);
    if (loadShared) return loadShared;
    loadShared = ensureWorker()
      .then(function (w) {
        if (loaded) return w;
        return new Promise(function (resolve, reject) {
          loadWait = {
            resolve: function () {
              resolve(w);
            },
            reject: reject,
          };
          try {
            w.postMessage({ type: "load" });
          } catch (err) {
            loadWait = null;
            reject(err);
          }
        });
      })
      .then(
        function (w) {
          return w;
        },
        function (err) {
          loaded = false;
          loadShared = null;
          rejectLoadWait(err);
          throw err;
        }
      );
    return loadShared;
  }

  var AlphaHeart = {
    ready: function () {
      return cacheComplete()
        .then(function (ok) {
          return markWeightsVerified(ok);
        })
        .catch(function () {
          verifiedWeights = false;
          return false;
        });
    },

    prepare: function (onProgress) {
      var progress = typeof onProgress === "function" ? onProgress : function () {};
      progress(0);
      prepareAbort = { cancelled: false };
      var abortFlag = prepareAbort;
      return cacheComplete()
        .then(function (complete) {
          if (complete) {
            markWeightsVerified(true);
            progress(0.9);
            return;
          }
          markWeightsVerified(false);
          var total = 0;
          FILES.forEach(function (f) {
            total += f.size;
          });
          var done = 0;
          var chain = Promise.resolve();
          FILES.forEach(function (spec) {
            chain = chain.then(function () {
              if (abortFlag.cancelled) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
              return idbGet(spec.key).then(function (row) {
                return fileOk(row, spec).then(function (ok) {
                  if (ok) {
                    done += spec.size;
                    progress(Math.min(0.9, (done / total) * 0.9));
                    return;
                  }
                  var last = 0;
                  return downloadFile(spec, function (received) {
                    var now = done + Math.min(received, spec.size);
                    if (now !== last) {
                      last = now;
                      progress(Math.min(0.9, (now / total) * 0.9));
                    }
                  }).then(function () {
                    done += spec.size;
                    progress(Math.min(0.9, (done / total) * 0.9));
                  });
                });
              });
            });
          });
          return chain.then(function () {
            markWeightsVerified(true);
          });
        })
        .then(function () {
          if (abortFlag.cancelled) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
          progress(0.92);
          return ensureLoaded();
        })
        .then(function () {
          progress(1);
          return true;
        })
        .catch(function (err) {
          if (!(err && err.name === "AbortError")) {
            loaded = false;
          }
          throw err;
        });
    },

    synthesize: function (englishText) {
      var text = String(englishText == null ? "" : englishText);
      if (!text.trim()) return Promise.reject(new Error("Heart synthesize text is empty"));
      if (text.length > MAX_CHARS) {
        return Promise.reject(new Error("Heart synthesize chunk exceeds 200 characters"));
      }
      var myGen = synthGen;
      var gate = canSkipWeightHash()
        ? Promise.resolve(true)
        : cacheComplete().then(function (ok) {
            if (!ok) {
              markWeightsVerified(false);
              throw new Error("Heart offline voice assets are not cached");
            }
            markWeightsVerified(true);
            return true;
          });
      return gate
        .then(function () {
          if (myGen !== synthGen) throw cancelledError();
          return ensureLoaded();
        })
        .then(function () {
          if (myGen !== synthGen) throw cancelledError();
          if (!worker) throw new Error("Heart worker is not available");
          return new Promise(function (resolve, reject) {
            var id = ++synthSeq;
            pending[id] = { resolve: resolve, reject: reject, cancelled: false };
            try {
              worker.postMessage({ type: "synth", id: id, text: text });
            } catch (err) {
              delete pending[id];
              reject(err);
            }
          });
        });
    },

    cancel: function () {
      synthGen += 1;
      if (prepareAbort) prepareAbort.cancelled = true;
      rejectAll(cancelledError());
      if (worker) {
        try {
          worker.postMessage({ type: "cancel" });
        } catch (e) {}
      }
    },
  };

  global.AlphaHeart = AlphaHeart;
})(typeof window !== "undefined" ? window : self);
