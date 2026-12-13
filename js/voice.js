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
// Věty jsou čistá logika bez DOM: node tools/test-voice.js
(function (root) {
  "use strict";

  var STORAGE_KEY = "vindobona_voice"; // "off" = vypnuto, jinak zapnuto
  var MANIFEST = "audio/index.json";

  var KIND_SPOKEN = {
    steam: "parní lokomotiva",
    diesel: "motorová lokomotiva",
    electric: "elektrická lokomotiva",
    railcar: "motorový vůz",
  };

  var T = {
    canCatch: "Můžeš ji chytit!",
    inAlbum: "Už ji máš v albu.",
    atPlace: "Jsi na místě, můžeš chytat!",
    badges: "Odznaky. Za každou celou sadu dostaneš odznak.",
    badgeDone: "Hotovo, odznak je tvůj!",
  };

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
    if (v.nickname) return v.nickname + "." + (KIND_SPOKEN[v.kind] ? " " + capital(KIND_SPOKEN[v.kind]) + "." : "");
    return capital((KIND_SPOKEN[v.kind] || "mašinka") + " " + spokenNumber(v.number)) + ".";
  }

  // Každá funkce vrací seznam vět; každá věta je jedna nahrávka.
  // status: "caught" | "ready" | jinak nic.
  function vehiclePhrases(v, status) {
    var out = [vehicleIntro(v)];
    if (status === "caught") out.push(T.inAlbum);
    else if (status === "ready") out.push(T.canCatch);
    return out;
  }

  function placePhrases(loc, ready) {
    var out = [spokenName(loc.name) + "."];
    if (ready) out.push(T.atPlace);
    return out;
  }

  function badgesPhrases() {
    return [T.badges];
  }

  function countPhrase(got, goal) {
    return "Máš " + got + " z " + goal + ".";
  }

  function setPhrases(set, p) {
    return ["Odznak " + spokenName(set.title) + ".", p.done ? T.badgeDone : countPhrase(p.got, p.goal)];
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
    TEXTS: T,
    spokenNumber: spokenNumber,
    spokenName: spokenName,
    vehicleIntro: vehicleIntro,
    vehiclePhrases: vehiclePhrases,
    placePhrases: placePhrases,
    badgesPhrases: badgesPhrases,
    setPhrases: setPhrases,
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

  if (root.fetch && root.Audio) {
    root
      .fetch(MANIFEST)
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
    return (
      enabled() &&
      !!have &&
      !!texts &&
      texts.length > 0 &&
      texts.every(function (t) {
        return have[t];
      })
    );
  }

  function playNext() {
    var t = queue.shift();
    if (!t) return;
    player.src = "audio/" + have[t];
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
