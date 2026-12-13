// Jazyky appky. Čeština je výchozí a zdrojová: texty v kódu jsou česky
// a slouží zároveň jako klíč do slovníku jiného jazyka (js/lang/en.js).
// Chybí-li překlad, ukáže se česky. Testy: node tools/test-i18n.js
//
//   t("Teď otevřeno")                      -> "Open now"
//   t("Jede {when}", { when: "so 10:00" })  -> "Runs Sat 10:00"
//   tn(n, "{n} mašinka", "{n} mašinky", "{n} mašinek")
//        česky podle 1 / 2–4 / 5+, anglicky ze slovníku ["{n} engine", "{n} engines"]
//   d("vehicles", v, "desc")                -> popis mašinky z data/en.json, jinak český
//
// Jazyk se volí v Nastavení (klíč vindobona_lang: "cs" | "en", nic = podle
// telefonu). Po změně se appka načte znovu, texty se tedy čtou jen jednou.
// Nový jazyk = js/lang/<kód>.js + data/<kód>.json + kód do LANGS.
(function (root) {
  "use strict";

  var KEY = "vindobona_lang";
  var LANGS = ["cs", "en"];
  var NAMES = { cs: "Čeština", en: "English" };
  var LOCALE = { cs: "cs-CZ", en: "en-GB" };

  var dicts = { cs: {} };
  var data = {}; // jazyk -> { locations: { id: { desc } }, vehicles: …, events: … }
  var current = "cs";

  var WD = {
    cs: {
      short: ["ne", "po", "út", "st", "čt", "pá", "so"],
      at: ["v neděli", "v pondělí", "v úterý", "ve středu", "ve čtvrtek", "v pátek", "v sobotu"],
    },
    en: {
      short: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      at: ["on Sunday", "on Monday", "on Tuesday", "on Wednesday", "on Thursday", "on Friday", "on Saturday"],
    },
  };
  var MONTHS = {
    cs: ["leden", "únor", "březen", "duben", "květen", "červen", "červenec", "srpen", "září", "říjen", "listopad", "prosinec"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  };

  function supported(l) {
    return LANGS.indexOf(l) >= 0;
  }

  function saved() {
    try {
      var v = root.localStorage && root.localStorage.getItem(KEY);
      return supported(v) ? v : null;
    } catch (e) {
      return null;
    }
  }

  // Podle jazyků telefonu: kdo má mezi nimi češtinu nebo slovenštinu,
  // dostane češtinu. Jinak první jazyk, který appka umí, a když žádný,
  // angličtinu (cizinec spíš rozumí anglicky než česky).
  function detect(langs) {
    langs = (langs || []).map(function (l) {
      return String(l || "").toLowerCase().slice(0, 2);
    });
    if (!langs.length) return "cs";
    if (langs.indexOf("cs") >= 0 || langs.indexOf("sk") >= 0) return "cs";
    for (var i = 0; i < langs.length; i++) if (supported(langs[i])) return langs[i];
    return "en";
  }

  function browserLangs() {
    var n = root.navigator;
    if (!n) return [];
    return n.languages && n.languages.length ? Array.prototype.slice.call(n.languages) : [n.language];
  }

  function fill(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
    });
  }

  function t(cs, vars) {
    var dict = dicts[current];
    var s = current !== "cs" && dict && typeof dict[cs] === "string" ? dict[cs] : cs;
    return fill(s, vars);
  }

  function csForm(n, one, few, many) {
    return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
  }

  function tn(n, one, few, many, vars) {
    var v = Object.assign({ n: n }, vars || {});
    var dict = dicts[current];
    var e = current !== "cs" && dict ? dict[one] : null;
    if (Array.isArray(e)) return fill(n === 1 ? e[0] : e[1], v);
    return fill(csForm(n, one, few, many), v);
  }

  // Přeložené pole z dat (popis, název akce…), jinak původní česky.
  function d(kind, obj, field) {
    if (!obj) return "";
    var tr = current !== "cs" && data[current] && data[current][kind] && data[current][kind][obj.id];
    return tr && tr[field] ? tr[field] : obj[field];
  }

  function withLang(l, fn) {
    var before = current;
    current = supported(l) ? l : "cs";
    try {
      return fn();
    } finally {
      current = before;
    }
  }

  function cap(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  // Den a měsíc: „14. 6.“ / „14 Jun“.
  function dm(day, monthIndex) {
    if (current === "cs") return day + ". " + (monthIndex + 1) + ".";
    return day + " " + MONTHS.en[monthIndex].slice(0, 3);
  }

  // Desetinné číslo: „2,5“ / „2.5“.
  function dec(x, digits) {
    var s = x.toFixed(digits == null ? 1 : digits);
    return current === "cs" ? s.replace(".", ",") : s;
  }

  var api = {
    KEY: KEY,
    LANGS: LANGS,
    NAMES: NAMES,
    detect: detect,
    lang: function () {
      return current;
    },
    // Uložená volba: "cs" | "en" | null (= podle telefonu).
    choice: saved,
    setChoice: function (l) {
      try {
        if (supported(l)) root.localStorage.setItem(KEY, l);
        else root.localStorage.removeItem(KEY);
      } catch (e) {}
      current = saved() || detect(browserLangs());
    },
    use: function (l) {
      current = supported(l) ? l : "cs";
    },
    add: function (l, dict) {
      dicts[l] = Object.assign(dicts[l] || {}, dict);
    },
    addData: function (l, json) {
      data[l] = json || {};
    },
    dict: function (l) {
      return dicts[l] || {};
    },
    t: t,
    tn: tn,
    d: d,
    withLang: withLang,
    locale: function () {
      return LOCALE[current] || LOCALE.cs;
    },
    weekdayShort: function (i) {
      return (WD[current] || WD.cs).short[i];
    },
    // „v sobotu“ / „on Saturday“; cap = s velkým písmenem na začátku věty.
    weekdayAt: function (i, capital) {
      var s = (WD[current] || WD.cs).at[i];
      return capital ? cap(s) : s;
    },
    month: function (i) {
      return (MONTHS[current] || MONTHS.cs)[i];
    },
    dm: dm,
    dec: dec,
    cap: cap,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    api.add("en", require("./lang/en.js"));
    return;
  }
  // Pevné texty v index.html: přeloží každý textový uzel a popisky
  // (aria-label, placeholder, title), které mají ve slovníku překlad.
  // Mezery kolem textu zůstanou, aby nesplynul se sousedním <strong>.
  api.translateDOM = function (node) {
    if (current === "cs" || !node) return;
    var doc = node.ownerDocument || node;
    var walker = doc.createTreeWalker(node, 4 /* NodeFilter.SHOW_TEXT */);
    var list = [];
    while (walker.nextNode()) list.push(walker.currentNode);
    list.forEach(function (tn) {
      var p = tn.parentNode;
      if (p && (p.nodeName === "SCRIPT" || p.nodeName === "STYLE")) return;
      // Text s vlastním lang (názvy jazyků v přepínači) se nepřekládá.
      for (var q = p; q && q !== node && q.nodeType === 1; q = q.parentNode) if (q.hasAttribute("lang")) return;
      var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(tn.nodeValue);
      if (!m[2]) return;
      var key = m[2].replace(/\s+/g, " ");
      var tr = t(key);
      if (tr !== key) tn.nodeValue = m[1] + tr + m[3];
    });
    Array.prototype.forEach.call(node.querySelectorAll("[aria-label],[placeholder],[title]"), function (e) {
      ["aria-label", "placeholder", "title"].forEach(function (a) {
        var v = e.getAttribute(a);
        if (v) e.setAttribute(a, t(v));
      });
    });
  };

  current = saved() || detect(browserLangs());
  if (root.document && root.document.documentElement) root.document.documentElement.lang = current;
  root.LM_I18N = api;
})(typeof window !== "undefined" ? window : this);
