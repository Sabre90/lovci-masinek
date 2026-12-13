// Hlas pro děti, které ještě neumí číst: appka řekne jméno mašinky a co se
// stalo („Hurá! Nová mašinka v albu: Papoušek.“). Používá hlas zabudovaný
// v telefonu (Web Speech API), nic se nikam neposílá a nic se nestahuje.
// Když telefon český hlas nemá, appka mlčí (cizí hlas by češtinu zkomolil)
// a v Nastavení poradí, jak ho přidat.
//
// Věty a výběr hlasu jsou čistá logika bez DOM: node tools/test-voice.js
(function (root) {
  "use strict";

  var STORAGE_KEY = "vindobona_voice"; // "off" = vypnuto, jinak zapnuto

  var KIND_SPOKEN = {
    steam: "parní lokomotiva",
    diesel: "motorová lokomotiva",
    electric: "elektrická lokomotiva",
    railcar: "motorový vůz",
  };

  // Číslo jako „477.043“ by hlas přečetl „tečka“. Tečku nahradíme čárkou
  // (krátká pauza), mezeru za písmenem necháme: „T 478, 3101“.
  function spokenNumber(num) {
    return String(num || "")
      .replace(/\./g, ", ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function vehicleName(v) {
    if (v.nickname) return v.nickname;
    return (KIND_SPOKEN[v.kind] || "mašinka") + " " + spokenNumber(v.number);
  }

  function capital(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  // Co zazní po klepnutí na mašinku. status: "caught" | "ready" | jinak nic.
  function vehiclePhrase(v, status) {
    var parts = [];
    if (v.nickname) {
      parts.push(v.nickname + ".");
      if (KIND_SPOKEN[v.kind]) parts.push(capital(KIND_SPOKEN[v.kind]) + ".");
    } else {
      parts.push(capital(vehicleName(v)) + ".");
    }
    if (status === "caught") parts.push("Už ji máš v albu.");
    else if (status === "ready") parts.push("Můžeš ji chytit!");
    return parts.join(" ");
  }

  function placePhrase(loc, ready) {
    return loc.name + "." + (ready ? " Jsi na místě, můžeš chytat!" : "");
  }

  // Bez rodu, aby to sedělo klukům i holkám.
  function catchPhrase(v) {
    return "Hurá! Nová mašinka v albu: " + vehicleName(v) + ".";
  }
  function stampPhrase(loc) {
    return "Hurá! Máš razítko: " + loc.name + ".";
  }

  function isCzech(voice) {
    return /^cs([-_]|$)/i.test(voice && voice.lang ? voice.lang : "");
  }

  // Nejlepší český hlas: v telefonu (funguje i bez signálu), vylepšený
  // před základním „compact“, výchozí před ostatními.
  function pickVoice(voices) {
    var cs = (voices || []).filter(isCzech);
    if (!cs.length) return null;
    function score(v) {
      var s = 0;
      if (v.localService) s += 4;
      if (/enhanced|premium|vylepšen/i.test(v.name || "")) s += 2;
      if (/compact/i.test(v.name || "")) s -= 1;
      if (v["default"]) s += 1;
      return s;
    }
    return cs.slice().sort(function (a, b) {
      return score(b) - score(a);
    })[0];
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    spokenNumber: spokenNumber,
    vehicleName: vehicleName,
    vehiclePhrase: vehiclePhrase,
    placePhrase: placePhrase,
    catchPhrase: catchPhrase,
    stampPhrase: stampPhrase,
    isCzech: isCzech,
    pickVoice: pickVoice,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }

  // ---------- Prohlížeč ----------

  var synth = root.speechSynthesis;
  var supported = !!(synth && root.SpeechSynthesisUtterance);
  var voice = null;
  var voicesLoaded = false; // seznam hlasů už prohlížeč dodal
  var listeners = [];

  function refreshVoices() {
    if (!supported) return;
    var list = synth.getVoices() || [];
    if (list.length) voicesLoaded = true;
    voice = pickVoice(list);
    listeners.forEach(function (fn) {
      fn();
    });
  }
  if (supported) {
    refreshVoices();
    if (synth.addEventListener) synth.addEventListener("voiceschanged", refreshVoices);
    else synth.onvoiceschanged = refreshVoices;
  }

  function enabled() {
    try {
      return root.localStorage.getItem(STORAGE_KEY) !== "off";
    } catch (e) {
      return true;
    }
  }

  function setEnabled(on) {
    try {
      if (on) root.localStorage.removeItem(STORAGE_KEY);
      else root.localStorage.setItem(STORAGE_KEY, "off");
    } catch (e) {}
    if (!on && supported) synth.cancel();
  }

  // "ok" = mluví česky, "none" = telefon český hlas nemá,
  // "unsupported" = prohlížeč hlas vůbec neumí.
  function status() {
    if (!supported) return "unsupported";
    if (voice) return "ok";
    // Některé Androidy seznam hlasů nevydají vůbec, ale česky mluvit umí:
    // pak to zkusíme s jazykem cs-CZ a nechme rozhodnout telefon.
    return voicesLoaded ? "none" : "ok";
  }

  function canSpeak() {
    return enabled() && status() === "ok";
  }

  function say(text) {
    if (!text || !canSpeak()) return;
    try {
      synth.cancel(); // nová věta přeruší starou, děti klepou rychle
      var u = new root.SpeechSynthesisUtterance(text);
      u.lang = voice ? voice.lang.replace("_", "-") : "cs-CZ";
      if (voice) u.voice = voice;
      u.rate = 0.95;
      u.pitch = 1.05;
      synth.speak(u);
    } catch (e) {}
  }

  api.supported = supported;
  api.enabled = enabled;
  api.setEnabled = setEnabled;
  api.status = status;
  api.canSpeak = canSpeak;
  api.say = say;
  api.onChange = function (fn) {
    listeners.push(fn);
  };
  root.LM_VOICE = api;
})(typeof window !== "undefined" ? window : this);
