// Půjčení alba: strana rodiče (Nastavení > Účet, jen po přihlášení).
// Rodič řekne, na jak dlouho, a appka vytvoří dokument loans/{kód} a odkaz
// s QR kódem. Druhý telefon (js/loan.js) do něj připisuje úlovky (added)
// a tenhle modul je přebírá do alba v účtu. Volá ho js/cloud.js.
(function () {
  "use strict";
  var I = window.LM_I18N;
  var t = I.t,
    tn = I.tn;
  var MAX_DAYS = 31; // firestore.rules dovolí nejvýš 32
  var GRACE_MS = 7 * 864e5; // jako v js/loan.js a firestore.rules

  // Čerstvý úlovek se nepřebírá hned: na druhém telefonu ho dítě může vrátit
  // („Omyl“), po převzetí už to jde jen tady.
  var UNDO_MS = 2 * 60 * 1000;

  var c = null; // { f, db, uid, album, render } z js/cloud.js
  var unsubscribe = null;
  var loans = []; // { token, until: Date, base, added, name, pending }
  var ready = false; // album z účtu už je načtené, dá se do něj přebírat
  var open = false; // rozbalený formulář
  var choice = null; // "0" | "3" | "7" | "date"
  var date = "";
  var busy = false;
  var error = "";
  var shown = null; // kód půjčky, u které je vidět QR
  var ending = null; // kód půjčky, u které se ptáme na ukončení

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (x) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[x];
    });
  }
  function dayText(d) {
    return d.toLocaleDateString(I.locale(), { weekday: "long", day: "numeric", month: "numeric" });
  }
  function ymd(d) {
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  // Půjčka platí vždy do konce dne.
  function endOfDay(addDays) {
    var d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + addDays, 23, 59, 59);
  }
  function until() {
    if (choice === null) return null;
    if (choice !== "date") return endOfDay(Number(choice));
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date);
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
    return d >= endOfDay(0) && d <= endOfDay(MAX_DAYS) ? d : null;
  }
  function newToken() {
    var s = "";
    crypto.getRandomValues(new Uint8Array(16)).forEach(function (b) {
      s += String.fromCharCode(b);
    });
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  }
  function link(token) {
    return window.location.origin + window.location.pathname.replace(/index\.html$/, "") + "#pujcit=" + token;
  }
  function ref(token) {
    return c.f.doc(c.db, "loans", token);
  }
  function active() {
    return loans.filter(function (l) {
      return l.until > new Date();
    });
  }

  // ---------- Obrazovka ----------

  function qrHTML(token) {
    if (!window.qrcode) return "";
    var q = window.qrcode(0, "M");
    q.addData(link(token));
    q.make();
    return '<div class="lend-qr" role="img" aria-label="' + t("QR kód s odkazem na album") + '">' + q.createSvgTag({ cellSize: 4, margin: 16, scalable: true }) + "</div>";
  }

  function loanHTML(l) {
    var h =
      '<div class="lend-item"><p class="lend-until"><strong>' + t("Album je půjčené") + "</strong> " +
      t("Platí do: {day}", { day: esc(dayText(l.until)) }) + "</p>";
    if (shown === l.token) {
      h +=
        "<p>" + t("Druhý telefon namíří foťák na kód, nebo mu pošlete odkaz. Kdo ho má, může do alba přidávat.") + "</p>" +
        qrHTML(l.token) +
        '<div class="acc-form-row"><button type="button" class="acc-btn acc-primary" data-lend="send">' + t("Poslat odkaz") + "</button>" +
        '<button type="button" class="acc-btn" data-lend="hide">' + t("Hotovo") + "</button></div>";
    } else if (ending === l.token) {
      h +=
        "<p>" + t("Opravdu ukončit? Druhý telefon už do alba nic nového nechytí. Úlovky, které v albu jsou, zůstanou.") + "</p>" +
        '<div class="acc-form-row"><button type="button" class="acc-btn acc-danger" data-lend="endYes">' + t("Ukončit") + "</button>" +
        '<button type="button" class="acc-btn" data-lend="endNo">' + t("Nechat") + "</button></div>";
    } else {
      h +=
        '<div class="acc-form-row"><button type="button" class="acc-btn" data-lend="show">' + t("Ukázat odkaz") + "</button>" +
        '<button type="button" class="acc-btn" data-lend="end">' + t("Ukončit") + "</button></div>";
    }
    return '<div data-token="' + l.token + '">' + h + "</div></div>";
  }

  function formHTML() {
    var opts = [
      ["0", t("Jen dnes")],
      ["3", t("3 dny")],
      ["7", t("Týden")],
      ["date", t("Datum")],
    ];
    var u = until();
    return (
      '<div class="acc-form lend-form">' +
      '<p class="lend-lead">' + t("Děda nebo babička otevře odkaz ve svém telefonu, bez přihlášení. Co tam dítě chytí, přibude v tomhle albu. Fotky zůstanou v jejich telefonu.") + "</p>" +
      '<p class="lend-q" id="lendQ">' + t("Na jak dlouho album půjčíte?") + "</p>" +
      '<div class="seg lend-seg" role="group" aria-labelledby="lendQ">' +
      opts
        .map(function (o) {
          return '<button type="button" data-days="' + o[0] + '" aria-pressed="' + (choice === o[0]) + '"' + (choice === o[0] ? ' class="active"' : "") + ">" + o[1] + "</button>";
        })
        .join("") +
      "</div>" +
      (choice === "date"
        ? "<label>" + t("Poslední den půjčky") + '<input type="date" id="lendDate" min="' + ymd(endOfDay(0)) + '" max="' + ymd(endOfDay(MAX_DAYS)) + '" value="' + esc(date) + '" /></label>'
        : "") +
      '<p class="lend-until" id="lendUntil">' + untilText(u) + "</p>" +
      (error ? '<p class="acc-msg err" role="alert">' + esc(error) + "</p>" : "") +
      '<div class="acc-form-row"><button type="button" class="acc-btn acc-primary" id="lendCreate"' + (u && !busy ? "" : " disabled") + ">" + t("Vytvořit odkaz") + "</button>" +
      '<button type="button" class="acc-btn" id="lendCancel">' + t("Zrušit") + "</button></div>" +
      "</div>"
    );
  }
  function untilText(u) {
    if (u) return t("Platí do: {day}", { day: esc(dayText(u)) }) + "<br>" + t("Ukončit to můžete kdykoli dřív.");
    return choice === "date" ? t("Nejdéle na měsíc.") : "";
  }

  function html() {
    if (!c) return "";
    return (
      '<div class="lend">' +
      active().map(loanHTML).join("") +
      (open ? formHTML() : '<button type="button" class="acc-btn" id="lendOpen">' + t("Půjčit album do jiného telefonu") + "</button>") +
      "</div>"
    );
  }

  function bind(area) {
    if (!c) return;
    function on(id, ev, fn) {
      var b = document.getElementById(id);
      if (b) b.addEventListener(ev, fn);
    }
    on("lendOpen", "click", function () {
      open = true;
      choice = null;
      date = error = "";
      c.render();
    });
    on("lendCancel", "click", function () {
      open = false;
      c.render();
    });
    on("lendCreate", "click", create);
    // Bez překreslení, ať se výběr data v telefonu nezavře pod rukama.
    on("lendDate", "input", function (ev) {
      date = ev.target.value;
      var u = until();
      document.getElementById("lendUntil").innerHTML = untilText(u);
      document.getElementById("lendCreate").disabled = !u || busy;
    });
    area.querySelectorAll("[data-days]").forEach(function (b) {
      b.addEventListener("click", function () {
        choice = b.getAttribute("data-days");
        c.render();
      });
    });
    area.querySelectorAll("[data-lend]").forEach(function (b) {
      b.addEventListener("click", function () {
        var token = b.closest("[data-token]").getAttribute("data-token");
        var what = b.getAttribute("data-lend");
        if (what === "send") return share(token);
        if (what === "endYes") return end(token);
        ending = what === "end" ? token : null;
        shown = null;
        if (what === "show") return show(token);
        c.render();
      });
    });
  }

  // Knihovna na QR kód (vendor/qrcode) se načte, až když je potřeba.
  function loadQR() {
    if (window.qrcode) return Promise.resolve();
    return new Promise(function (resolve) {
      var s = document.createElement("script");
      s.src = "vendor/qrcode/qrcode.js";
      s.onload = s.onerror = resolve; // bez knihovny zbude odkaz
      document.head.appendChild(s);
    });
  }
  function show(token) {
    return loadQR().then(function () {
      shown = token;
      if (c) c.render();
    });
  }

  function share(token) {
    var u = link(token);
    if (navigator.share) {
      navigator.share({ title: t("Půjčené album"), text: t("Půjčuju vám album do Lovců mašinek. Otevřete odkaz a můžete lovit:"), url: u }).catch(function () {});
      return;
    }
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(
      function () {
        window.LovciAlbum.toast(t("Odkaz je zkopírovaný."));
      },
      function () {
        window.prompt(t("Zkopírujte odkaz:"), u);
      }
    );
  }

  // ---------- Firestore ----------

  function create() {
    var u = until();
    if (!u || busy) return;
    if (!navigator.onLine) {
      error = t("Chybí připojení k internetu.");
      return c.render();
    }
    var token = newToken();
    busy = true;
    error = "";
    c.render();
    c.f
      .setDoc(ref(token), {
        owner: c.uid,
        name: c.album.name().trim(),
        until: c.f.Timestamp.fromDate(u),
        createdAt: c.f.serverTimestamp(),
        base: c.album.get(),
        added: {},
      })
      .then(
        function () {
          busy = false;
          open = false;
          return show(token);
        },
        function (e) {
          console.warn("[půjčení] založení", e);
          busy = false;
          error = t("Album se nepodařilo půjčit. Zkuste to prosím znovu.");
          if (c) c.render();
        }
      );
  }

  // Ukončení jen posune konec na teď. Úlovky, které na druhém telefonu ještě
  // čekají na signál, se tak týden dají doposlat a dítě o ně nepřijde.
  function end(token) {
    ending = null;
    c.f.updateDoc(ref(token), { until: c.f.serverTimestamp() }).catch(function (e) {
      console.warn("[půjčení] ukončení", e);
      if (!c) return;
      c.album.toast(t("Půjčku se nepodařilo ukončit. Zkuste to prosím znovu."));
    });
    c.render();
  }

  // Které úlovky z druhého telefonu patří do alba. Neznámý klíč (mašinka,
  // kterou tahle verze appky ještě nemá) počká na příště.
  function newCatches(l) {
    var out = {};
    var app = window.LovciApp;
    Object.keys(l.added).forEach(function (k) {
      var at = l.added[k];
      if (typeof at !== "string" || !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(at)) return;
      if (Date.now() - Date.parse(at) < UNDO_MS) return;
      if (!(Date.parse(at) <= l.until.getTime() + 36e5)) return;
      var known = k.slice(0, 2) === "v:" ? app.vehById[k.slice(2)] : k.slice(0, 2) === "z:" ? window.LM_MOMENTS.byId(k.slice(2)) : app.locById[k];
      if (known) out[k] = at;
    });
    return out;
  }

  // Přebere úlovky do alba a dá druhému telefonu vědět, co v albu přibylo tady.
  function sync() {
    if (!c) return;
    ready = true;
    var f = c.f;
    loans.forEach(function (l) {
      if (l.pending) return;
      var got = newCatches(l);
      var keys = Object.keys(got);
      var album = c.album.get();
      if (keys.length) {
        var fresh = {};
        var args = [ref(l.token)];
        keys.forEach(function (k) {
          if (!album[k] || got[k] < album[k]) fresh[k] = got[k];
          args.push(new f.FieldPath("base", k), fresh[k] || album[k], new f.FieldPath("added", k), f.deleteField());
        });
        var b = f.writeBatch(c.db);
        if (Object.keys(fresh).length) b.set(f.doc(c.db, "albums", c.uid), { caught: fresh, updatedAt: f.serverTimestamp() }, { merge: true });
        b.update.apply(b, args);
        l.pending = true;
        b.commit().catch(function (e) {
          console.warn("[půjčení] převzetí", e);
        });
        var n = Object.keys(fresh).filter(function (k) {
          return !album[k] && k.slice(0, 2) !== "z:";
        }).length;
        if (n) c.album.toast(tn(n, "Z půjčeného alba přibyla {n} známka", "Z půjčeného alba přibyly {n} známky", "Z půjčeného alba přibylo {n} známek"));
        return;
      }
      if (l.until > new Date()) {
        var name = c.album.name().trim();
        if (!same(album, l.base) || name !== l.name) {
          l.pending = true;
          f.updateDoc(ref(l.token), { base: album, name: name }).catch(function (e) {
            console.warn("[půjčení] album", e);
          });
        }
      } else if (Date.now() > l.until.getTime() + GRACE_MS) {
        l.pending = true;
        f.deleteDoc(ref(l.token)).catch(function () {});
      }
    });
  }
  function same(a, b) {
    var ka = Object.keys(a);
    return (
      ka.length === Object.keys(b).length &&
      ka.every(function (k) {
        return a[k] === b[k];
      })
    );
  }

  function start(ctx) {
    stop();
    c = ctx;
    var f = c.f;
    unsubscribe = f.onSnapshot(
      f.query(f.collection(c.db, "loans"), f.where("owner", "==", c.uid)),
      { includeMetadataChanges: true },
      function (snap) {
        loans = snap.docs
          .map(function (d) {
            var x = d.data({ serverTimestamps: "estimate" });
            return {
              token: d.id,
              until: x.until.toDate(),
              base: x.base || {},
              added: x.added || {},
              name: x.name || "",
              pending: d.metadata.hasPendingWrites || snap.metadata.fromCache,
            };
          })
          .sort(function (a, b) {
            return a.until - b.until;
          });
        // Výběr data v telefonu nepřekreslovat pod rukama.
        if (!(document.activeElement && document.activeElement.id === "lendDate")) c.render();
        if (ready) sync();
      },
      function (e) {
        console.warn("[půjčení] odběr", e);
      }
    );
  }
  function stop() {
    if (unsubscribe) unsubscribe();
    unsubscribe = null;
    c = null;
    loans = [];
    ready = open = busy = false;
    shown = ending = choice = null;
  }

  // Před smazáním účtu: s ním musí zmizet i půjčky.
  function removeAll() {
    if (!c) return Promise.resolve();
    var f = c.f;
    var db = c.db;
    var uid = c.uid;
    stop();
    return f.getDocs(f.query(f.collection(db, "loans"), f.where("owner", "==", uid))).then(
      function (s) {
        return Promise.all(
          s.docs.map(function (d) {
            return f.deleteDoc(d.ref);
          })
        );
      },
      function (e) {
        // Pravidla pro půjčky ve Firebase ještě nejsou, takže ani půjčky.
        if (e && e.code === "permission-denied") return;
        throw e;
      }
    );
  }

  document.addEventListener("lovci:tick", function () {
    if (ready) sync();
  });

  window.LM_LEND = { start: start, stop: stop, sync: sync, html: html, bind: bind, removeAll: removeAll };
})();
