// Úložiště fotek úlovků. Fotky zůstávají v telefonu (IndexedDB), nikam se
// neposílají a nic je nevyhodnocuje. Rozhraní je záměrně malé, aby se dalo
// později nahradit nebo doplnit cloudem (přihlášení a synchronizace):
//
//   LM_PHOTOS.put(id, blob)  -> Promise
//   LM_PHOTOS.get(id)        -> Promise<Blob|null>
//   LM_PHOTOS.remove(id)     -> Promise
//   LM_PHOTOS.url(id)        -> Promise<string|null>  (object URL, cachované)
//   LM_PHOTOS.compress(file) -> Promise<Blob>        (max 1024 px, JPEG)
//   LM_PHOTOS.setBackend(b)  -> nahradí úložiště objektem s put/get/remove
(function (root) {
  "use strict";

  var DB_NAME = "lovci-masinek-photos";
  var STORE = "photos";
  var MAX_SIDE = 1024;
  var QUALITY = 0.72;

  var dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise(function (resolve, reject) {
        if (!root.indexedDB) return reject(new Error("IndexedDB není k dispozici"));
        var req = root.indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () {
          req.result.createObjectStore(STORE);
        };
        req.onsuccess = function () {
          resolve(req.result);
        };
        req.onerror = function () {
          reject(req.error);
        };
      });
    }
    return dbPromise;
  }

  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var t = d.transaction(STORE, mode);
        var req = fn(t.objectStore(STORE));
        t.oncomplete = function () {
          resolve(req && req.result);
        };
        t.onerror = t.onabort = function () {
          reject(t.error);
        };
      });
    });
  }

  var localBackend = {
    put: function (id, blob) {
      return tx("readwrite", function (s) {
        return s.put({ blob: blob, at: new Date().toISOString() }, id);
      });
    },
    get: function (id) {
      return tx("readonly", function (s) {
        return s.get(id);
      }).then(function (rec) {
        return rec ? rec.blob : null;
      });
    },
    remove: function (id) {
      return tx("readwrite", function (s) {
        return s.delete(id);
      });
    },
  };

  var backend = localBackend;
  var urls = {};

  function forget(id) {
    if (urls[id]) {
      urls[id].then(function (u) {
        if (u) URL.revokeObjectURL(u);
      });
      delete urls[id];
    }
  }

  function compress(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var src = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(src);
        var scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.round(img.naturalWidth * scale),
          h = Math.round(img.naturalHeight * scale);
        var c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        c.toBlob(
          function (b) {
            b ? resolve(b) : reject(new Error("Fotku nejde zmenšit"));
          },
          "image/jpeg",
          QUALITY
        );
      };
      img.onerror = function () {
        URL.revokeObjectURL(src);
        reject(new Error("Fotku nejde načíst"));
      };
      img.src = src;
    });
  }

  root.LM_PHOTOS = {
    put: function (id, blob) {
      forget(id);
      return backend.put(id, blob);
    },
    get: function (id) {
      return backend.get(id);
    },
    remove: function (id) {
      forget(id);
      return backend.remove(id);
    },
    url: function (id) {
      if (!urls[id]) {
        urls[id] = backend
          .get(id)
          .then(function (b) {
            return b ? URL.createObjectURL(b) : null;
          })
          .catch(function () {
            return null;
          });
      }
      return urls[id];
    },
    compress: compress,
    setBackend: function (b) {
      Object.keys(urls).forEach(forget);
      backend = b || localBackend;
    },
    localBackend: localBackend,
  };
})(this);
