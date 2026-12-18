// Hlas pro děti, které ještě neumí číst: po klepnutí na reproduktor appka
// řekne jméno mašinky a co se děje. Sama od sebe nikdy nemluví.
//
// Hlas telefonu zněl roboticky, proto appka pouští nahrávky namluvené
// předem neuronovým hlasem Azure (cs-CZ-Grant:MAI-Voice-2.1). Vyrábí je
// tools/make-audio.mjs v GitHub Actions (.github/workflows/nahravky.yml)
// po každé změně dat; audio/index.json říká, který text je v kterém souboru.
// Věta se skládá z několika nahrávek („Papoušek. Parní lokomotiva.“ +
// „Můžeš ji chytit!“). Když některá nahrávka chybí, reproduktor se neukáže.
//
// Jiné jazyky (js/i18n.js) mají vlastní nahrávky v audio/<jazyk>/ a vlastní
// hlas (tools/make-audio.mjs). Česká jména (přezdívky, místa) jsou ve větě
// v «…», generátor je pak nechá hlas vyslovit česky.
//
// Věty jsou čistá logika bez DOM: node tools/test-voice.js
(function (root) {
  "use strict";

  var STORAGE_KEY = "vindobona_voice"; // "off" = vypnuto, jinak zapnuto
  var I = root.LM_I18N || (typeof require === "function" ? require("./i18n.js") : null);
  var M = root.LM_MOMENTS || (typeof require === "function" ? require("./moments.js") : null);

  // Složka s nahrávkami: čeština audio/, ostatní audio/<jazyk>/.
  function dir(lang) {
    return !lang || lang === "cs" ? "audio/" : "audio/" + lang + "/";
  }

  function kindSpoken(k) {
    return (
      {
        steam: I.t("parní lokomotiva"),
        diesel: I.t("motorová lokomotiva"),
        electric: I.t("elektrická lokomotiva"),
        railcar: I.t("motorový vůz"),
      }[k] || ""
    );
  }

  function texts() {
    return {
      canCatch: I.t("Můžeš ji chytit!"),
      inAlbum: I.t("Už ji máš v albu."),
      atPlace: I.t("Jsi na místě, můžeš chytat!"),
      badges: I.t("Odznaky. Za každou celou sadu dostaneš odznak."),
      badgeDone: I.t("Hotovo, odznak je tvůj!"),
      doneVehicle: I.t("Hotovo! Mašinka je v albu."),
      doneStamp: I.t("Hotovo! Razítko je v albu."),
    };
  }

  // České jméno v cizojazyčné větě: «Papoušek».
  function cz(name) {
    return I.lang() === "cs" ? name : "«" + name + "»";
  }

  // Číslo jako „477.043“ by hlas přečetl „tečka“. Tečku nahradíme čárkou
  // (krátká pauza), mezeru za písmenem necháme: „T 478, 3101“.
  function spokenNumber(num) {
    return String(num || "")
      .replace(/\./g, ", ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Závorky v názvu („Posázavský motoráček (Praha–Vrané…)“) se nečtou,
  // čísla lokomotiv bez „tečka“.
  function spokenName(name) {
    return String(name || "")
      .replace(/\s*\([^)]*\)/g, "")
      .replace(/(\d)\.(\d)/g, "$1, $2")
      .replace(/\s+/g, " ")
      .trim();
  }

  function capital(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function vehicleIntro(v) {
    var kind = kindSpoken(v.kind);
    if (v.nickname) return cz(v.nickname) + "." + (kind ? " " + capital(kind) + "." : "");
    var num = spokenNumber(v.number);
    if (/[^\x00-\x7f]/.test(num)) num = cz(num); // „ČKD 2984“ česky
    return capital((kind || I.t("mašinka")) + " " + num) + ".";
  }

  // Každá funkce vrací seznam vět; každá věta je jedna nahrávka.
  // status: "caught" | "ready" | jinak nic.
  function vehiclePhrases(v, status) {
    var out = [vehicleIntro(v)];
    var T = texts();
    if (status === "caught") out.push(T.inAlbum);
    else if (status === "ready") out.push(T.canCatch);
    return out;
  }

  function placePhrases(loc, ready) {
    var out = [cz(spokenName(loc.name)) + "."];
    if (ready) out.push(texts().atPlace);
    return out;
  }

  function badgesPhrases() {
    return [texts().badges];
  }

  function countPhrase(got, goal) {
    return I.t("Máš {n} z {total}.", { n: got, total: goal });
  }

  function setPhrases(set, p) {
    var name = spokenName(set.title);
    return [I.t("Odznak {name}.", { name: set.proper ? cz(name) : name }), p.done ? texts().badgeDone : countPhrase(p.got, p.goal)];
  }

  // Překvapivý odznak za zážitek (js/moments.js): jméno a co to bylo.
  function momentPhrases(m) {
    return [I.t("Odznak {name}.", { name: m.title }), m.sub];
  }

  // Obrazovka „Hotovo“ po chycení: co se stalo a úkol (když je).
  function donePhrases(isVehicle, task) {
    var out = [isVehicle ? texts().doneVehicle : texts().doneStamp];
    if (task) out.push(task.text);
    return out;
  }

  // Všechny věty, které appka může říct: podle nich se vyrábějí nahrávky.
  function allTexts(vehicles, locations, sets) {
    var seen = {};
    var out = [];
    function add(t) {
      if (!seen[t]) {
        seen[t] = true;
        out.push(t);
      }
    }
    var T = texts();
    Object.keys(T).forEach(function (k) {
      add(T[k]);
    });
    (vehicles || []).forEach(function (v) {
      add(vehicleIntro(v));
    });
    (locations || []).forEach(function (l) {
      add(placePhrases(l, false)[0]);
    });
    (sets || []).forEach(function (s) {
      add(setPhrases(s, { done: true })[0]);
      for (var n = 0; n < s.goal; n++) add(countPhrase(n, s.goal));
    });
    if (M) {
      M.list().forEach(function (m) {
        momentPhrases(m).forEach(add);
      });
      M.tasks().forEach(function (tk) {
        add(tk.text);
      });
    }
    return out;
  }

  // Jméno souboru z textu (FNV-1a, 32 bitů): stejné v appce i v generátoru.
  function fileFor(text) {
    var h = 0x811c9dc5;
    var s = unescape(encodeURIComponent(text)); // UTF-8 bajty
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ("0000000" + h.toString(16)).slice(-8) + ".mp3";
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    dir: dir,
    texts: texts,
    spokenNumber: spokenNumber,
    spokenName: spokenName,
    vehicleIntro: vehicleIntro,
    vehiclePhrases: vehiclePhrases,
    placePhrases: placePhrases,
    badgesPhrases: badgesPhrases,
    setPhrases: setPhrases,
    momentPhrases: momentPhrases,
    donePhrases: donePhrases,
    allTexts: allTexts,
    fileFor: fileFor,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }

  // ---------- Prohlížeč ----------

  var have = null; // text -> soubor, po načtení audio/index.json
  var listeners = [];
  var player = null;
  var queue = [];

  function notify() {
    listeners.forEach(function (fn) {
      fn();
    });
  }

  // Bez signálu (muzeum, údolí): nahrávky ukládá service worker (sw.js,
  // schránka AUDIO_CACHE), jakmile je telefon jednou stáhne. Tady víme,
  // které už v telefonu jsou, a reproduktor bez signálu ukážeme jen u nich.
  // Na signálu se nahrávky právě otevřené karty stáhnou dopředu, takže
  // místo prohlédnuté doma před výletem promluví i v muzeu bez signálu.
  var AUDIO_CACHE = "lm-audio-v1";
  var stored = {}; // soubor -> true
  var fetching = {};

  function cacheBox() {
    try {
      return root.caches && root.isSecureContext !== false ? root.caches.open(AUDIO_CACHE) : null;
    } catch (e) {
      return null;
    }
  }

  function loadStored() {
    var box = cacheBox();
    if (!box) return;
    box
      .then(function (c) {
        return c.keys();
      })
      .then(function (keys) {
        keys.forEach(function (r) {
          stored[r.url.split("/").pop()] = true;
        });
      })
      .catch(function () {});
  }

  function online() {
    return !root.navigator || root.navigator.onLine !== false;
  }

  function prefetch(files) {
    if (!online() || !root.navigator.serviceWorker || !root.navigator.serviceWorker.controller) return;
    files.forEach(function (f) {
      if (stored[f] || fetching[f]) return;
      fetching[f] = true;
      root
        .fetch(DIR + f)
        .then(function (r) {
          if (r.ok) stored[f] = true;
        })
        .catch(function () {})
        .then(function () {
          delete fetching[f];
        });
    });
  }

  var DIR = dir(I.lang());
  if (root.fetch && root.Audio) {
    loadStored();
    root
      .fetch(DIR + "index.json", { cache: "no-cache" })
      .then(function (r) {
        return r.ok ? r.json() : {};
      })
      .catch(function () {
        return {};
      })
      .then(function (m) {
        have = m || {};
        notify();
      });
  }

  function enabled() {
    try {
      return root.localStorage.getItem(STORAGE_KEY) !== "off";
    } catch (e) {
      return true;
    }
  }

  function stop() {
    queue = [];
    if (player) player.pause();
  }

  function setEnabled(on) {
    try {
      if (on) root.localStorage.removeItem(STORAGE_KEY);
      else root.localStorage.setItem(STORAGE_KEY, "off");
    } catch (e) {}
    if (!on) stop();
  }

  // "ok" = nahrávky jsou, "none" = ještě nejsou vyrobené, "loading".
  function status() {
    if (have === null) return "loading";
    return Object.keys(have).length ? "ok" : "none";
  }

  // Reproduktor jen když jsou nahrávky pro všechny věty.
  function canSay(texts) {
    var ok =
      enabled() &&
      !!have &&
      !!texts &&
      texts.length > 0 &&
      texts.every(function (t) {
        return have[t];
      });
    if (!ok) return false;
    var files = texts.map(function (t) {
      return have[t];
    });
    if (online()) {
      prefetch(files);
      return true;
    }
    return files.every(function (f) {
      return stored[f];
    });
  }

  function playNext() {
    var t = queue.shift();
    if (!t) return;
    player.src = DIR + have[t];
    if (online()) stored[have[t]] = true; // sw.js si ji teď uloží
    var p = player.play();
    if (p && p.catch) p.catch(function () {});
  }

  function say(texts) {
    if (!canSay(texts)) return;
    if (!player) {
      player = new root.Audio();
      player.addEventListener("ended", playNext);
    }
    player.pause();
    queue = texts.slice();
    playNext();
  }

  api.enabled = enabled;
  api.setEnabled = setEnabled;
  api.status = status;
  api.canSay = canSay;
  api.say = say;
  api.stop = stop;
  api.onChange = function (fn) {
    listeners.push(fn);
  };
  root.LM_VOICE = api;
})(typeof window !== "undefined" ? window : this);
