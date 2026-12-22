// Půjčené album: tenhle telefon (děda) chytá do alba někoho jiného (vnuk).
// Rodič půjčku založí ve svém účtu (js/lend.js) a pošle odkaz #pujcit=<kód>.
// Děda se nepřihlašuje. Kód je náhodný a pustí ho jen k dokumentu
// loans/{kód}: přečte z něj album (base) a zapíše úlovky (added). Do účtu
// rodiče nevidí; úlovky si odtud přebere telefon rodiče.
//
// Vlastní album v tomhle telefonu zůstane po dobu půjčky nedotčené a po
// vrácení se zase ukáže. Bez signálu úlovky čekají v localStorage.
// Mluví rovnou s Firestore REST, takže se kvůli dědovi nenačítá Firebase SDK.
(function () {
  "use strict";
  var I = window.LM_I18N;
  var t = I.t,
    tn = I.tn;
  var cfg = window.LOVCI_CLOUD || {};
  var fb = cfg.firebase;

  var KEY = "vindobona_loan"; // { token, until, name, base, added, ops, mine }
  var QKEY = "vindobona_loan_q"; // vrácené půjčky s neodeslanými úlovky
  var EKEY = "vindobona_loan_end"; // vrácené půjčky, které děda ještě neodklikl
  var GRACE_MS = 7 * 864e5; // úlovky bez signálu se dají doposlat (stejně ve firestore.rules)
  var LINK = /^#pujcit=([A-Za-z0-9_-]{22,43})$/;

  function read(k, def) {
    try {
      return JSON.parse(window.localStorage.getItem(k)) || def;
    } catch (e) {
      return def;
    }
  }
  function write(k, v) {
    try {
      if (v == null || (Array.isArray(v) && !v.length)) window.localStorage.removeItem(k);
      else window.localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) {
      return false;
    }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function dayText(iso) {
    return new Date(iso).toLocaleDateString(I.locale(), { weekday: "long", day: "numeric", month: "numeric" });
  }

  var loan = read(KEY, null);
  var linkToken = (LINK.exec(window.location.hash) || [])[1] || null;

  // ---------- Firestore REST ----------

  var DOCS = fb ? "projects/" + fb.projectId + "/databases/(default)/documents" : "";
  function url(path) {
    var host = cfg.emulator ? "http://127.0.0.1:8080" : "https://firestore.googleapis.com";
    return host + "/v1/" + DOCS + path + (path.indexOf("?") < 0 ? "?" : "&") + "key=" + encodeURIComponent(fb.apiKey);
  }
  function plainMap(v) {
    var out = {};
    var f = (v && v.mapValue && v.mapValue.fields) || {};
    Object.keys(f).forEach(function (k) {
      if (typeof f[k].stringValue === "string") out[k] = f[k].stringValue;
    });
    return out;
  }
  // -> půjčka | null (skončila nebo neexistuje); bez spojení Promise selže
  function load(token) {
    return fetch(url("/loans/" + token), { credentials: "omit", cache: "no-store" }).then(function (r) {
      if (r.status === 403 || r.status === 404) return null;
      if (!r.ok) throw new Error("loan " + r.status);
      return r.json().then(function (d) {
        var f = d.fields || {};
        return {
          token: token,
          owner: (f.owner || {}).stringValue || "",
          until: (f.until || {}).timestampValue,
          name: ((f.name || {}).stringValue || "").slice(0, 30),
          base: plainMap(f.base),
          added: plainMap(f.added),
        };
      });
    });
  }
  // Zapíše jen dotčené klíče, takže se dva telefony se stejným odkazem nepřepíšou.
  function send(token, ops) {
    var fields = {};
    var paths = Object.keys(ops).map(function (k) {
      if (ops[k]) fields[k] = { stringValue: ops[k] };
      return "added.`" + k + "`";
    });
    return fetch(url(":commit"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({
        writes: [
          {
            update: { name: DOCS + "/loans/" + token, fields: { added: { mapValue: { fields: fields } } } },
            updateMask: { fieldPaths: paths },
            currentDocument: { exists: true },
          },
        ],
      }),
    }).then(function (r) {
      if (!r.ok) throw new Error("loan write " + r.status);
    });
  }

  // ---------- Album během půjčky ----------

  function album() {
    var out = Object.assign({}, loan.base, loan.added);
    Object.keys(loan.ops).forEach(function (k) {
      if (loan.ops[k]) out[k] = loan.ops[k];
      else if (!loan.base[k]) delete out[k];
    });
    return out;
  }
  function expired() {
    return Date.now() >= Date.parse(loan.until);
  }

  var flushing = null;
  var rev = 0; // roste s každým úlovkem: starší odpověď ze serveru se pak nepoužije
  function flush() {
    if (!loan || !Object.keys(loan.ops).length) return Promise.resolve();
    if (flushing) return flushing;
    var token = loan.token;
    var ops = Object.assign({}, loan.ops);
    flushing = send(token, ops)
      .then(function () {
        if (!loan || loan.token !== token) return;
        Object.keys(ops).forEach(function (k) {
          if (ops[k]) loan.added[k] = ops[k];
          else delete loan.added[k];
          // Mezitím se to mohlo změnit (Omyl hned po chycení).
          if (loan.ops[k] === ops[k]) delete loan.ops[k];
        });
        write(KEY, loan);
      })
      .then(
        function () {
          flushing = null;
          renderBar();
          if (loan && Object.keys(loan.ops).length) return flush();
        },
        function (e) {
          flushing = null;
          console.warn("[půjčka] uložení", e);
          renderBar();
        }
      );
    return flushing;
  }

  // Vrácené půjčky, ze kterých ještě něco neodešlo.
  function flushOld() {
    read(QKEY, []).forEach(function (q) {
      function drop() {
        write(QKEY, read(QKEY, []).filter(function (x) {
          return x.token !== q.token;
        }));
      }
      if (Date.now() > Date.parse(q.until) + GRACE_MS) return drop();
      send(q.token, q.ops).then(drop, function () {});
    });
  }

  function refresh() {
    if (!loan) return Promise.resolve();
    if (expired()) return finish("expired");
    var token = loan.token;
    var at;
    return flush()
      .then(function () {
        at = rev;
        return load(token);
      })
      .then(function (d) {
        if (!loan || loan.token !== token) return;
        if (!d) return finish("ended");
        if (at !== rev) return refresh();
        loan.until = d.until;
        loan.name = d.name;
        loan.base = d.base;
        loan.added = d.added;
        write(KEY, loan);
        if (window.LovciAlbum) window.LovciAlbum.replace(album());
        renderBar();
      })
      .catch(function (e) {
        console.warn("[půjčka] načtení", e); // bez signálu se hraje dál z uložené kopie
      });
  }

  function start(d) {
    if (loan) putAway("replaced");
    var ok = write(KEY, { token: d.token, until: d.until, name: d.name, base: d.base, added: d.added, ops: {}, mine: [] });
    if (ok) reload();
    return ok;
  }

  function putAway(why) {
    if (Object.keys(loan.ops).length) {
      write(QKEY, read(QKEY, []).concat({ token: loan.token, until: loan.until, ops: loan.ops }));
    }
    write(EKEY, read(EKEY, []).concat({ token: loan.token, name: loan.name, mine: loan.mine, why: why }));
    loan = null;
    write(KEY, null);
  }
  function finish(why) {
    putAway(why);
    reload();
  }
  // Appka se načte znovu: přepnutí mezi vlastním a půjčeným albem pak nemá
  // žádné mezistavy (účet, album, fotky).
  function reload() {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    window.location.reload();
  }

  // ---------- Fotky ----------

  // Fotky z výletu mají vlastní klíče, ať nepřepíšou fotky vlastního alba.
  function photoKey(token, k) {
    return "loan:" + token + ":" + k;
  }
  if (loan && window.LM_PHOTOS) {
    var B = window.LM_PHOTOS.localBackend;
    var tok = loan.token;
    window.LM_PHOTOS.setBackend({
      put: function (k, b) {
        return B.put(photoKey(tok, k), b);
      },
      get: function (k) {
        return B.get(photoKey(tok, k));
      },
      remove: function (k) {
        return B.remove(photoKey(tok, k));
      },
    });
  }
  function photosOf(end) {
    if (!window.LM_PHOTOS) return Promise.resolve([]);
    return Promise.all(
      (end.mine || []).map(function (k) {
        return window.LM_PHOTOS.localBackend.get(photoKey(end.token, k)).catch(function () {
          return null;
        });
      })
    ).then(function (l) {
      return l.filter(Boolean);
    });
  }

  // ---------- Obrazovka ----------

  var bar = document.getElementById("loanBar");
  var asking = false; // potvrzení „Vrátit album“

  function whose(name) {
    return name ? '<p class="loan-name">' + esc(name) + "</p>" : "";
  }
  function on(id, fn) {
    var b = document.getElementById(id);
    if (b) b.addEventListener("click", fn);
  }

  function renderBar() {
    if (!bar || !loan) return;
    var n = Object.keys(loan.ops).length;
    bar.innerHTML =
      '<div class="loan-bar">' +
      '<div class="loan-txt"><strong>' + (loan.name ? t("Půjčené album: {name}", { name: esc(loan.name) }) : t("Půjčené album")) + "</strong>" +
      "<span>" + t("Platí do: {day}", { day: esc(dayText(loan.until)) }) + "</span>" +
      (n ? '<span class="loan-wait">' + tn(n, "{n} úlovek čeká na internet", "{n} úlovky čekají na internet", "{n} úlovků čeká na internet") + "</span>" : "") +
      "</div>" +
      (asking ? "" : '<button type="button" class="btn-mini" id="loanReturn">' + t("Vrátit") + "</button>") +
      "</div>" +
      (asking
        ? '<div class="loan-ask"><p>' + t("Opravdu album vrátit? Úlovky v něm zůstanou a tady se zase ukáže vaše vlastní.") + "</p>" +
          '<div class="acc-form-row"><button type="button" class="acc-btn acc-primary" id="loanReturnYes">' + t("Vrátit album") + "</button>" +
          '<button type="button" class="acc-btn" id="loanReturnNo">' + t("Nechat") + "</button></div></div>"
        : "");
    on("loanReturn", function () {
      asking = true;
      renderBar();
    });
    on("loanReturnNo", function () {
      asking = false;
      renderBar();
    });
    on("loanReturnYes", function () {
      finish("returned");
    });
  }

  function card(inner) {
    bar.innerHTML = '<div class="intro loan-card">' + inner + "</div>";
    window.scrollTo(0, 0);
  }

  function clearLink() {
    linkToken = null;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  function renderOffer() {
    var title = '<h2 class="intro-title">' + t("Půjčené album") + "</h2>";
    card(title + "<p>" + t("Načítám…") + "</p>");
    var close = '<button type="button" class="btn-plain" id="loanClose">' + t("Zavřít") + "</button>";
    function onClose() {
      clearLink();
      renderIdle();
    }
    load(linkToken).then(
      function (d) {
        if (!d) {
          card(title + "<p>" + t("Tahle půjčka už skončila. Řekněte si o nový odkaz.") + "</p>" + close);
          return on("loanClose", onClose);
        }
        var uid = null;
        try {
          uid = window.localStorage.getItem("vindobona_cloud_uid");
        } catch (e) {}
        if (uid && uid === d.owner) {
          card(title + "<p>" + t("Tenhle odkaz je pro druhý telefon. Pošlete ho tomu, komu album půjčujete.") + "</p>" + close);
          return on("loanClose", onClose);
        }
        card(
          title + whose(d.name) +
            "<p>" + t("Co teď spolu v tomhle telefonu chytíte, přibude v půjčeném albu. Přihlašovat se nemusíte.") + "</p>" +
            "<p><strong>" + t("Platí do: {day}", { day: esc(dayText(d.until)) }) + "</strong></p>" +
            '<button type="button" class="acc-btn acc-primary" id="loanStart">' + t("Začít lovit") + "</button>" +
            '<button type="button" class="btn-link" id="loanClose">' + t("Teď ne") + "</button>"
        );
        on("loanClose", onClose);
        on("loanStart", function () {
          if (!start(d)) card(title + "<p>" + t("Prohlížeč nedovolil album uložit. Zkuste odkaz otevřít mimo anonymní okno.") + "</p>");
        });
      },
      function () {
        card(
          title + "<p>" + t("Album se nepodařilo načíst. Zkontrolujte připojení k internetu.") + "</p>" +
            '<button type="button" class="btn-plain" id="loanRetry">' + t("Zkusit znovu") + "</button>"
        );
        on("loanRetry", renderOffer);
      }
    );
  }

  // Po vrácení: potvrzení a fotky z výletu, které jsou jen v tomhle telefonu.
  function renderEnd(end) {
    photosOf(end).then(function (blobs) {
      var files = blobs.map(function (b, i) {
        return new File([b], "masinka-" + (i + 1) + ".jpg", { type: "image/jpeg" });
      });
      var canShare = files.length && navigator.canShare && navigator.canShare({ files: files });
      var why =
        end.why === "expired" ? t("Půjčka skončila.") : end.why === "ended" ? t("Půjčka byla ukončena.") : t("Album je vrácené.");
      card(
        '<h2 class="intro-title">' + why + "</h2>" + whose(end.name) +
          "<p>" + t("Tady je zase vaše vlastní album.") + "</p>" +
          (files.length
            ? "<p>" + t("Fotky z výletu jsou jen v tomhle telefonu. Než je smažete, pošlete je nebo si je podržením prstu uložte.") + "</p>" +
              '<div class="loan-photos">' +
              files
                .map(function (f) {
                  return '<img alt="" src="' + URL.createObjectURL(f) + '" />';
                })
                .join("") +
              "</div>" +
              (canShare ? '<button type="button" class="acc-btn acc-primary" id="loanShare">' + t("Poslat fotky") + "</button>" : "") +
              '<button type="button" class="btn-link" id="loanEndOk">' + t("Smazat fotky a zavřít") + "</button>"
            : '<button type="button" class="btn-plain" id="loanEndOk">' + t("Rozumím") + "</button>")
      );
      on("loanShare", function () {
        navigator.share({ files: files }).catch(function () {});
      });
      on("loanEndOk", function () {
        (end.mine || []).forEach(function (k) {
          if (window.LM_PHOTOS) window.LM_PHOTOS.localBackend.remove(photoKey(end.token, k)).catch(function () {});
        });
        write(EKEY, read(EKEY, []).slice(1));
        renderIdle();
      });
    });
  }

  function renderIdle() {
    if (!bar) return;
    bar.innerHTML = "";
    if (loan) return renderBar();
    var ends = read(EKEY, []);
    if (ends.length) renderEnd(ends[0]);
  }

  // ---------- Pro app.js a cloud.js ----------

  window.LM_LOAN = {
    active: function () {
      return !!loan;
    },
    album: album,
    // Známka, která už je v albu dítěte: vrátit ji jde jen v jeho telefonu.
    locked: function (k) {
      return !!(loan && loan.base[k]);
    },
    name: function () {
      return loan ? loan.name : "";
    },
  };

  if (!fb || !fb.apiKey) return;

  document.addEventListener("lovci:catch", function (ev) {
    if (!loan) return;
    rev++;
    loan.ops[ev.detail.id] = ev.detail.at;
    if (loan.mine.indexOf(ev.detail.id) < 0) loan.mine.push(ev.detail.id);
    write(KEY, loan);
    renderBar();
    flush();
  });
  document.addEventListener("lovci:uncatch", function (ev) {
    if (!loan) return;
    rev++;
    loan.ops[ev.detail.id] = null;
    loan.mine = loan.mine.filter(function (k) {
      return k !== ev.detail.id;
    });
    write(KEY, loan);
    renderBar();
    flush();
  });
  document.addEventListener("lovci:ready", function () {
    // Stejný odkaz podruhé: půjčka už běží.
    if (loan && linkToken === loan.token) clearLink();
    if (linkToken) renderOffer();
    else renderIdle();
    flushOld();
    refresh();
  });
  document.addEventListener("lovci:tick", function () {
    if (loan && expired()) finish("expired");
  });
  window.addEventListener("online", function () {
    flushOld();
    refresh();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") refresh();
  });
  // Odkaz otevřený v okně, kde už appka běží, stránku sám nenačte.
  window.addEventListener("hashchange", function () {
    if (LINK.test(window.location.hash)) window.location.reload();
  });
})();
