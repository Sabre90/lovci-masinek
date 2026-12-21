// Akce v okolí pro rodiče:
//  1) v záložce Lovit seznam „Brzy v okolí“ (akce na příštích 14 dní do
//     zvolené vzdálenosti od telefonu),
//  2) v Nastavení volba vzdálenosti a zapnutí upozornění (Web Push).
//
// Upozornění posílá jednou denně GitHub Action (tools/send-push.mjs). Do
// Firestore push/{id} se uloží jen adresa pro doručení upozornění (od
// prohlížeče), přibližná poloha domova (na desetinu stupně, asi 10 km)
// a zvolená vzdálenost. Nic o dítěti ani o albu. Vypnutím se záznam smaže.
// Appka (js/app.js) dává data přes window.LovciApp a události lovci:ready
// a lovci:pos, víc o ní tento soubor neví.
(function () {
  "use strict";
  var N = window.LM_NEARBY;
  var I = window.LM_I18N;
  var t = I.t;
  var CFG = window.LOVCI_CLOUD || {};
  var FB = CFG.firebase || {};
  var KEY = "vindobona_nearby"; // { r: 50, push: { id, la, lo } | null }
  var LIST_DAYS = 14;
  var LIST_MAX = 3;
  // Na počítači je vedle lístku místo, tak ukázat víc akcí.
  function wide() {
    return !!(window.matchMedia && window.matchMedia("(min-width: 1100px) and (min-height: 521px)").matches);
  }
  function listMax() {
    return wide() ? 5 : LIST_MAX;
  }
  // …a dívat se dál dopředu, ať sloupec vedle lístku není prázdný.
  function listDays() {
    return wide() ? 45 : LIST_DAYS;
  }

  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (e) {
      return {};
    }
  }
  var state = load();
  if (N.RADII.indexOf(state.r) < 0) state.r = N.DEFAULT_RADIUS;
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function app() {
    return window.LovciApp;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // ---------- Seznam „Brzy v okolí“ v záložce Lovit ----------

  // Odkud počítat: kde je telefon teď, jinak domov uložený pro upozornění.
  function origin() {
    var a = app();
    var p = a && a.pos();
    if (p) return { pos: p, home: false };
    if (state.push) return { pos: N.fromCoarse(state.push), home: true };
    return null;
  }

  function renderList() {
    var box = document.getElementById("nearbyArea");
    var a = app();
    if (!box || !a) return;
    var o = origin();
    if (!o) {
      box.innerHTML = "";
      return;
    }
    var today = a.today();
    var items = N.soon(a.events(), a.locById, o.pos, today, { days: listDays(), radiusKm: state.r });
    var html =
      '<h2 class="list-title nearby-title">' + t("Brzy v okolí") + ' <span class="muted">' +
      (o.home ? t("do {r} km od domova", { r: state.r }) : t("do {r} km", { r: state.r })) +
      "</span></h2>";
    if (!items.length) {
      html +=
        '<p class="nearby-none">' + (wide() ? t("Na příštích šest týdnů tu žádnou jízdu nemáme. Muzea ale fungují i bez akcí, vyber si níž.") : t("Na příští dva týdny tu žádnou jízdu nemáme. Muzea ale fungují i bez akcí, vyber si níž.")) + " " +
        '<button type="button" class="btn-inline" data-nearby-more>' + t("Celý jízdní řád") + "</button></p>";
      box.innerHTML = html;
    } else {
      html += '<div class="timetable nearby">';
      var max = listMax();
      items.slice(0, max).forEach(function (it, i) {
        var vs = (it.event.vehicles || [])
          .map(function (id) {
            return a.vehById[id];
          })
          .filter(Boolean);
        var lab = N.dayLabel(it.day, today);
        var sub = it.loc ? esc(it.loc.name) : "";
        if (it.event.place) sub += (sub ? " · " : "") + esc(it.event.place);
        if (vs.length) sub += (sub ? " · " : "") + esc(t("jede {list}", { list: vs.map(window.LM_VEHICLES.label).join(", ") }));
        html +=
          '<div class="tt-row nearby-row" role="button" tabindex="0" data-nearby="' + i + '">' +
          '<div class="tt-date"><span class="tt-w">' + esc(lab.top) + '</span><span class="nb-date">' + esc(lab.bottom) + "</span></div>" +
          '<div class="tt-main"><div class="tt-title">' + esc(I.d("events", it.event, "title") || (it.loc ? it.loc.name : "")) + "</div>" +
          '<div class="tt-place">' + sub + "</div></div>" +
          '<div class="nb-km">' + esc(o.home || !a.kmText ? N.kmShort(it.km) : a.kmText(it.km)) + "</div>" +
          "</div>";
      });
      html += "</div>";
      if (items.length > max)
        html += '<button type="button" class="btn-link nearby-more" data-nearby-more>' + t("Další akce ({n}) v jízdním řádu", { n: items.length - max }) + "</button>";
      box.innerHTML = html;
      box.querySelectorAll("[data-nearby]").forEach(function (row) {
        var it = items[+row.getAttribute("data-nearby")];
        function go() {
          if (it.loc) a.openSheet(it.loc.id);
        }
        row.addEventListener("click", go);
        row.addEventListener("keydown", function (ev) {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            go();
          }
        });
      });
    }
    box.querySelectorAll("[data-nearby-more]").forEach(function (b) {
      b.addEventListener("click", function () {
        a.selectTab("calendar");
      });
    });
  }

  // ---------- Upozornění (Web Push) ----------

  var busy = false;
  var msg = "";

  function isIOS() {
    return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }
  function pushConfigured() {
    return !!(CFG.vapidPublicKey && FB.apiKey && FB.projectId);
  }
  function pushSupported() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }

  function b64urlToBytes(s) {
    var pad = "=".repeat((4 - (s.length % 4)) % 4);
    var raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function bytesToB64url(buf) {
    var s = "";
    new Uint8Array(buf).forEach(function (b) {
      s += String.fromCharCode(b);
    });
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // Id záznamu = otisk adresy pro doručení. Kdo ji nezná, záznam nenajde.
  function idFor(endpoint) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)).then(function (h) {
      return Array.prototype.map
        .call(new Uint8Array(h), function (b) {
          return ("0" + b.toString(16)).slice(-2);
        })
        .join("")
        .slice(0, 32);
    });
  }

  function docUrl(id, mask) {
    var base = FB.emulator ? "http://" + (FB.emulatorHost || "127.0.0.1:8080") : "https://firestore.googleapis.com";
    var q = (mask || [])
      .map(function (f) {
        return "updateMask.fieldPaths=" + f;
      })
      .concat(["key=" + encodeURIComponent(FB.apiKey)])
      .join("&");
    return base + "/v1/projects/" + FB.projectId + "/databases/(default)/documents/push/" + id + "?" + q;
  }

  function today() {
    var a = app();
    return a ? a.today() : new Date().toISOString().slice(0, 10);
  }

  // Jazyk upozornění: posílá se jen u jiného jazyka než češtiny, ať starší
  // pravidla Firestore (bez pole `lang`) dál fungují pro české odběry.
  // Když pravidla `lang` ještě neznají, uloží se odběr bez něj (česky).
  var savedLang = "cs"; // v jakém jazyce se odběr naposledy opravdu uložil
  function writeSub(sub, home) {
    var lang = I.lang();
    savedLang = lang;
    if (lang === "cs") return writeSubFields(sub, home, null);
    return writeSubFields(sub, home, lang).catch(function () {
      savedLang = "cs";
      return writeSubFields(sub, home, null);
    });
  }

  function writeSubFields(sub, home, lang) {
    var j = sub.toJSON();
    return idFor(j.endpoint).then(function (id) {
      var fields = {
        endpoint: { stringValue: j.endpoint },
        p256dh: { stringValue: j.keys.p256dh },
        auth: { stringValue: j.keys.auth },
        la: { integerValue: String(home.la) },
        lo: { integerValue: String(home.lo) },
        r: { integerValue: String(state.r) },
        since: { stringValue: today() },
      };
      if (lang) fields.lang = { stringValue: lang };
      // Bez jazyka se `lang` v masce smaže (odběr přepnutý zpátky na češtinu).
      var mask = Object.keys(fields).concat(lang ? [] : ["lang"]);
      return fetch(docUrl(id, mask), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: fields }),
        credentials: "omit",
      }).then(function (r) {
        if (!r.ok) throw new Error("firestore " + r.status);
        return id;
      });
    });
  }

  function deleteDoc(id) {
    return fetch(docUrl(id), { method: "DELETE", credentials: "omit" }).then(function (r) {
      if (!r.ok && r.status !== 404) throw new Error("firestore " + r.status);
    });
  }

  function currentHome() {
    var a = app();
    var p = a && a.pos();
    if (p) return Promise.resolve(N.coarse(p));
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) return reject(new Error("no-geo"));
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          resolve(N.coarse({ lat: pos.coords.latitude, lon: pos.coords.longitude }));
        },
        function () {
          reject(new Error("no-geo"));
        },
        { timeout: 10000, maximumAge: 600000 }
      );
    });
  }

  function failText(e) {
    if (e && e.message === "no-geo") return t("Bez polohy nevíme, kde je domov. Povolte appce polohu a zkuste to znovu.");
    if (e && e.message === "denied") return t("Telefon upozornění nepovolil. Můžete je povolit v nastavení telefonu.");
    return t("Nepovedlo se to. Zkuste to prosím za chvíli znovu.");
  }

  function run(p, okText) {
    busy = true;
    msg = "";
    renderSettings();
    return p
      .then(function () {
        msg = okText;
      })
      .catch(function (e) {
        msg = failText(e);
      })
      .then(function () {
        busy = false;
        renderSettings();
        renderList();
      });
  }

  function enablePush() {
    var home;
    return run(
      currentHome()
        .then(function (h) {
          home = h;
          return Notification.requestPermission();
        })
        .then(function (perm) {
          if (perm !== "granted") throw new Error("denied");
          return navigator.serviceWorker.ready;
        })
        .then(function (reg) {
          return reg.pushManager.getSubscription().then(function (s) {
            return (
              s ||
              reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(CFG.vapidPublicKey) })
            );
          });
        })
        .then(function (sub) {
          return writeSub(sub, home);
        })
        .then(function (id) {
          state.push = { id: id, la: home.la, lo: home.lo, lang: savedLang };
          save();
        }),
      t("Hotovo. Ozveme se pár dní před akcí.")
    );
  }

  function disablePush() {
    var id = state.push && state.push.id;
    return run(
      navigator.serviceWorker.ready
        .then(function (reg) {
          return reg.pushManager.getSubscription();
        })
        .then(function (s) {
          return s && s.unsubscribe();
        })
        .catch(function () {})
        .then(function () {
          return id && deleteDoc(id);
        })
        .then(function () {
          state.push = null;
          save();
        }),
      t("Upozornění jsou vypnutá a záznam je smazaný.")
    );
  }

  // Domov = místo, kde právě jste. Nebo uložení nové vzdálenosti.
  function resave(okText, newHome) {
    return run(
      (newHome ? currentHome() : Promise.resolve({ la: state.push.la, lo: state.push.lo })).then(function (home) {
        return navigator.serviceWorker.ready
          .then(function (reg) {
            return reg.pushManager.getSubscription();
          })
          .then(function (sub) {
            if (!sub) throw new Error("nosub");
            return writeSub(sub, home);
          })
          .then(function (id) {
            var old = state.push.id;
            state.push = { id: id, la: home.la, lo: home.lo, lang: savedLang };
            save();
            if (old !== id) return deleteDoc(old).catch(function () {});
          });
      }),
      okText
    );
  }

  // Při otevření appky: prohlížeč občas adresu pro doručení vymění,
  // nebo ji uživatel zrušil v nastavení. Záznam pak srovnáme.
  function checkSubscription() {
    if (!state.push || !pushSupported() || !pushConfigured()) return;
    navigator.serviceWorker.ready
      .then(function (reg) {
        return reg.pushManager.getSubscription();
      })
      .then(function (sub) {
        if (!sub || Notification.permission !== "granted") {
          var old = state.push.id;
          state.push = null;
          save();
          renderSettings();
          return deleteDoc(old).catch(function () {});
        }
        return idFor(sub.endpoint).then(function (id) {
          // Po změně jazyka v Nastavení se odběr přepíše, ať chodí ve správném jazyce.
          if (id === state.push.id && (state.push.lang || "cs") === I.lang()) return;
          return writeSub(sub, state.push).then(function (newId) {
            var old = state.push.id;
            state.push.id = newId;
            state.push.lang = savedLang;
            save();
            if (old !== newId) return deleteDoc(old).catch(function () {});
          });
        });
      })
      .catch(function () {});
  }

  function renderSettings() {
    var box = document.getElementById("notifyArea");
    if (!box) return;
    var html =
      '<p class="set-lead">' + t("Jak daleko jste ochotni za mašinkami jet? Podle toho appka ukazuje „Brzy v okolí“ a posílá upozornění.") + "</p>" +
      '<div class="seg" id="radiusSwitch" role="group" aria-label="' + t("Vzdálenost") + '">' +
      N.RADII.map(function (r) {
        var on = r === state.r;
        return '<button type="button" data-radius="' + r + '" aria-pressed="' + on + '"' + (on ? ' class="active"' : "") + ">" + r + " km</button>";
      }).join("") +
      "</div>";

    var on = !!state.push;
    var push = "";
    if (!pushConfigured()) {
      push = '<p class="pass-lead">' + t("Upozornění do telefonu brzy přibudou.") + "</p>";
    } else if (on) {
      push =
        '<p class="pass-lead">' + t("Zapnuto. Pár dní před akcí do {r} km od domova vám přijde upozornění, nejvýš jedno denně.", { r: state.r }) + "</p>" +
        '<button type="button" class="btn-plain" data-push="home"' + (busy ? " disabled" : "") + ">" + t("Domov je tady, kde právě jsem") + "</button>" +
        '<button type="button" class="btn-plain" data-push="off"' + (busy ? " disabled" : "") + ">" + t("Vypnout upozornění") + "</button>";
    } else if (!pushSupported()) {
      push =
        isIOS() && !standalone()
          ? '<p class="pass-lead">' + t("Na iPhonu a iPadu chodí upozornění jen do appky na ploše. V Safari klepněte na Sdílet → Přidat na plochu, otevřete Mašinky z plochy a zapněte upozornění tady.") + "</p>"
          : '<p class="pass-lead">' + t("Tento prohlížeč upozornění neumí. Zkuste Chrome, Edge, Firefox nebo Safari.") + "</p>";
    } else if (Notification.permission === "denied") {
      push = '<p class="pass-lead">' + t("Upozornění má appka v telefonu zakázaná. Povolte je v nastavení telefonu (nebo prohlížeče) a vraťte se sem.") + "</p>";
    } else {
      push =
        '<p class="pass-lead">' + t("Když bude do {r} km od domova jezdit historický vlak, pošleme vám pár dní předem upozornění, třeba „V sobotu jedou mašinky 20 km od vás“.", { r: state.r }) + "</p>" +
        '<button type="button" class="btn-catch" data-push="on"' + (busy ? " disabled" : "") + ">" + t("Zapnout upozornění") + "</button>" +
        '<p class="pass-fine">' + t("Domov = místo, kde upozornění zapnete. Uložíme ho jen přibližně (na 10 km) spolu se zvolenou vzdáleností, nic o dítěti. Vypnutím se záznam smaže.") + "</p>";
    }
    html +=
      '<div class="pass nb-pass"><div class="pass-top"><strong>' + t("Upozornění na akce") + '</strong><span class="pass-state">' +
      (on ? t("Zapnuto") : t("Vypnuto")) +
      '</span></div><div class="pass-body">' +
      push +
      (msg ? '<p class="acc-msg" role="status">' + esc(msg) + "</p>" : "") +
      "</div></div>";
    box.innerHTML = html;

    box.querySelectorAll("[data-radius]").forEach(function (b) {
      b.addEventListener("click", function () {
        var r = +b.getAttribute("data-radius");
        if (r === state.r) return;
        state.r = r;
        save();
        msg = "";
        renderList();
        if (state.push) resave(t("Uloženo: upozornění do {r} km.", { r: r }), false);
        else renderSettings();
      });
    });
    box.querySelectorAll("[data-push]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (busy) return;
        var what = b.getAttribute("data-push");
        if (what === "on") enablePush();
        else if (what === "off") disablePush();
        else if (what === "home") resave(t("Domov je uložený tady."), true);
      });
    });
  }

  document.addEventListener("lovci:ready", function () {
    renderList();
    renderSettings();
    checkSubscription();
  });
  document.addEventListener("lovci:pos", renderList);
  document.addEventListener("lovci:tick", renderList);
})();
