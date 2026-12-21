// Zážitky a úkoly po chycení. Čistá logika bez DOM: node tools/test-moments.js
//
// 1) Překvapivé odznaky za zážitek („Lov s babičkou“, „Mašinka v dešti“,
//    „Ranní ptáče“…). Dítě je dopředu nevidí: v albu se ukáže jen ten, který
//    už má, a přijde jako překvapení. Část se pozná sama při chycení (čas,
//    výletní vlak, akce, kolik toho dnes chytilo), část zapíše rodič na
//    obrazovce „Hotovo“ klepnutím na obrázek (kdo byl s námi, jaké je počasí).
//    Odznak se ukládá do alba jako klíč "z:<id>" s datem, takže se zálohuje
//    do účtu stejně jako úlovky. Nic dalšího (kdo s kým jel) se neukládá.
// 2) Obrázkový úkol po chycení („Najdi komín“, „Spočítej velká kola“) pro
//    dítě a rodiče. Nehodnotí se, je to jen pozvánka se na mašinku podívat.
//
// Proč takhle (výzkum v poznámkách projektu): odměna jako nečekaná oslava,
// ne slíbená („udělej X, dostaneš Y“); žádné série dní, „jen dnes“ ani
// náhodné balíčky.
(function (root) {
  "use strict";

  var V = root.LM_VEHICLES || (typeof require === "function" ? require("./vehicles.js") : null);
  var I = root.LM_I18N || (typeof require === "function" ? require("./i18n.js") : null);

  var PREFIX = "z:";
  var BIG_DAY = 5; // mašinek za den pro „Velký lovecký den“

  // ---------- Obrázky (40×40, obrys inkoustem, ploché barvy) ----------
  var INK = "#22232e";
  var PAPER = "#fffaf0";
  var SKIN = "#f1c9a0";
  function g(body) {
    return (
      '<svg viewBox="0 0 40 40" class="pict" aria-hidden="true" focusable="false"><g fill="none" stroke="' + INK +
      '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' + body + "</g></svg>"
    );
  }
  // Postava: hlava, tělo; `top` = vlasy/klobouk, `x` posun, `s` měřítko.
  function person(x, s, shirt, top, extra) {
    var hx = x,
      hy = 14 * s + (1 - s) * 30;
    var r = 6 * s;
    var body =
      '<path d="M' + (x - 9 * s) + " 38V" + (hy + r + 9 * s) + "c0-" + 5 * s + " " + 4 * s + "-" + 8 * s + " " + 9 * s + "-" + 8 * s +
      "s" + 9 * s + " " + 3 * s + " " + 9 * s + " " + 8 * s + 'V38z" fill="' + shirt + '"/>';
    return body + '<circle cx="' + hx + '" cy="' + hy + '" r="' + r + '" fill="' + SKIN + '"/>' + (top ? top(hx, hy, r) : "") + (extra || "");
  }
  var HAIR = {
    bun: function (x, y, r) {
      return '<circle cx="' + x + '" cy="' + (y - r - 2) + '" r="3" fill="#c4c2c8"/><path d="M' + (x - r) + " " + y + "a" + r + " " + r + " 0 0 1 " + 2 * r + ' 0z" fill="#c4c2c8"/>' +
        '<path d="M' + (x - 4) + " " + (y + 1) + "h3M" + (x + 1) + " " + (y + 1) + 'h3" stroke-width="1.6"/>';
    },
    hat: function (x, y, r) {
      return '<path d="M' + (x - r - 3) + " " + (y - 3) + "h" + (2 * r + 6) + '" stroke-width="2.4"/><path d="M' + (x - r + 1) + " " + (y - 3) + "v-5h" + (2 * r - 2) + 'v5z" fill="#5d5a62"/>' +
        '<path d="M' + (x - 3) + " " + (y + 3) + "q3 2 6 0" + '" stroke-width="1.6"/>';
    },
    long: function (x, y, r) {
      return '<path d="M' + (x - r - 1) + " " + (y + r + 2) + "V" + y + "a" + (r + 1) + " " + (r + 1) + " 0 0 1 " + (2 * r + 2) + " 0V" + (y + r + 2) + "h-3V" + (y - 1) + "h-" + (2 * r - 4) + "V" + (y + r + 2) + 'z" fill="#7a3b2a"/>';
    },
    short: function (x, y, r) {
      return '<path d="M' + (x - r) + " " + (y - 1) + "a" + r + " " + r + " 0 0 1 " + 2 * r + " 0c-3-1-7-1-" + 2 * r + ' 0z" fill="#3b3d4a"/>';
    },
    kid: function (x, y, r) {
      return '<path d="M' + (x - r) + " " + y + "a" + r + " " + r + " 0 0 1 " + 2 * r + ' 0z" fill="#b8761f"/>';
    },
    cap: function (x, y, r) {
      return '<path d="M' + (x - r) + " " + y + "a" + r + " " + r + " 0 0 1 " + 2 * r + " 0h" + 4 + 'z" fill="#2a5d9f"/>';
    },
  };
  var CLOUD = '<path d="M9 25a6 6 0 0 1 2-11.6A8 8 0 0 1 26.5 12 6.5 6.5 0 0 1 31 25z" fill="' + PAPER + '"/>';
  var SNOWFLAKE =
    '<path d="M20 5v30M7 12.5l26 15M7 27.5l26-15M16 7l4 3 4-3M16 33l4-3 4 3M7.5 17l4.5-.5-1.5-4.5M32.5 23l-4.5.5 1.5 4.5M7.5 23l4.5.5-1.5 4.5M32.5 17l-4.5-.5 1.5-4.5" stroke="#2a5d9f" stroke-width="2.4"/>';
  var SUN = '<circle cx="20" cy="20" r="7.5" fill="#e6ad2e"/><path d="M20 4v5M20 31v5M4 20h5M31 20h5M8.7 8.7l3.5 3.5M27.8 27.8l3.5 3.5M8.7 31.3l3.5-3.5M27.8 12.2l3.5-3.5"/>';

  var PICTS = {
    // kdo byl s námi
    babicka: g(person(20, 1, "#8e2b32", HAIR.bun)),
    deda: g(person(20, 1, "#3d7f4f", HAIR.hat)),
    mama: g(person(20, 1, "#c8372a", HAIR.long)),
    tata: g(person(20, 1, "#2a5d9f", HAIR.short)),
    sourozenec: g(person(20, 0.85, "#e6ad2e", HAIR.kid)),
    kamarad: g(person(13, 0.7, "#3d7f4f", HAIR.cap) + person(27, 0.7, "#c8372a", HAIR.kid)),
    // počasí
    slunce: g(SUN),
    dest: g(CLOUD + '<path d="M13 29l-2 5M20 29l-2 5M27 29l-2 5" stroke="#2a5d9f" stroke-width="2.4"/>'),
    snih: g(SNOWFLAKE),
    // zážitky, které se poznají samy
    prvni: g('<circle cx="20" cy="20" r="15" fill="#e6ad2e"/><circle cx="20" cy="20" r="11" stroke-dasharray="2 3"/><path d="M17 15l4-3v16M16 28h9" stroke-width="2.6"/>'),
    jizdenka: g('<path d="M5 11h30v6a3 3 0 0 0 0 6v6H5v-6a3 3 0 0 0 0-6z" fill="#e6ad2e"/><path d="M26 11v18" stroke-dasharray="2 2.5"/><path d="M10 17h11M10 23h8"/>'),
    vlajky: g('<path d="M3 8q17 10 34 0"/><path d="M7 10l3 9 4-7zM16 12.5l2.5 9 4-8.5zM25 12l3 8.5 3.5-9.5z" fill="#c8372a"/><path d="M11 11.5" /><path d="M5 30h30M9 30v-7h8v7M23 30v-9h8v9" fill="#efe3c2"/>'),
    rano: g('<path d="M6 28a14 14 0 0 1 28 0z" fill="#e6ad2e"/><path d="M3 28h34M20 6v5M8 12l3.5 3.5M32 12l-3.5 3.5M3 33h34" />'),
    zima: g('<path d="M12 36V18a8 8 0 0 1 16 0v18z" fill="#c8372a"/><path d="M12 30h16" stroke-width="2.4"/><path d="M28 22l5-3a3 3 0 0 1 3 5l-8 6" fill="#c8372a"/><path d="M15 34h10" stroke="#fffaf0"/>'),
    vanoce: g('<path d="M20 4l8 10h-4l7 9h-4l7 9H6l7-9H9l7-9h-4z" fill="#3d7f4f"/><path d="M17 32h6v5h-6z" fill="#7a3b2a"/><circle cx="16" cy="22" r="1.8" fill="#c8372a"/><circle cx="24" cy="27" r="1.8" fill="#e6ad2e"/><circle cx="22" cy="15" r="1.8" fill="#c8372a"/>'),
    velkyden: g('<path d="M8 6h24v28H8z" fill="#fffaf0"/><path d="M12 12h5v5h-5zM23 12h5v5h-5zM12 23h5v5h-5zM23 23h5v5h-5z" fill="#c8372a"/><circle cx="20" cy="20" r="3.2" fill="#e6ad2e"/>'),
    dvemista: g('<path d="M11 32c-5-7-7-10-7-14a7 7 0 0 1 14 0c0 4-2 7-7 14z" fill="#c8372a"/><circle cx="11" cy="18" r="2.4" fill="#fffaf0"/><path d="M29 32c-5-7-7-10-7-14a7 7 0 0 1 14 0c0 4-2 7-7 14z" fill="#2a5d9f"/><circle cx="29" cy="18" r="2.4" fill="#fffaf0"/><path d="M13 36h14" stroke-dasharray="2 3"/>'),
    zasetady: g('<path d="M30 14a12 12 0 1 0 2 10" stroke-width="2.6"/><path d="M31 6v8h-8" stroke-width="2.6"/><path d="M20 26c-3-4-4-6-4-8a4 4 0 0 1 8 0c0 2-1 4-4 8z" fill="#c8372a"/>'),
    // úkoly
    kola: g('<circle cx="20" cy="20" r="15" fill="#c8372a"/><circle cx="20" cy="20" r="11"/><path d="M20 9v22M9 20h22M12.2 12.2l15.6 15.6M27.8 12.2L12.2 27.8"/><circle cx="20" cy="20" r="3.5" fill="' + INK + '"/>'),
    komin: g('<path d="M14 36V20h12v16z" fill="#3b3d4a"/><path d="M11 20h18v-4H11z" fill="#3b3d4a"/><path d="M18 12c-3-2-1-5 2-5s3-4 7-3c3 1 3 4 1 5" fill="#c4c2c8"/>'),
    kabina: g('<path d="M6 36V10h28v26z" fill="#2a5d9f"/><path d="M11 14h18v12H11z" fill="#fffaf0"/><circle cx="20" cy="21" r="3.5" fill="' + SKIN + '"/><path d="M16 26c0-3 8-3 8 0"/>'),
    tendr: g('<path d="M5 34V16h30v18z" fill="#3b3d4a"/><path d="M6 16c3-6 8-6 10-3 3-5 9-5 11 0 3-3 7-2 8 3z" fill="' + INK + '"/><path d="M5 25h30" stroke="#c8372a" stroke-width="2.6"/>'),
    sberac: g('<path d="M2 6h36" stroke-width="1.6"/><path d="M11 9h18" stroke-width="2.6"/><path d="M20 9l-8 10 8 10 8-10z"/><path d="M4 29h32v8H4z" fill="#2a5d9f"/>'),
    cislo: g('<path d="M4 12h32v16H4z" fill="#3b3d4a"/><path d="M9 24v-8l-2 2M14 17a2 2 0 0 1 4 0c0 2-4 4-4 7h4M21 16h4l-2 3a2.5 2.5 0 1 1-2 4" stroke="#fffaf0" stroke-width="1.8"/><circle cx="29" cy="24" r="1" fill="#fffaf0" stroke="#fffaf0"/>'),
    barva: g('<path d="M20 4c8 0 16 6 16 14 0 5-4 6-7 6-4 0-5 3-3 6 2 4-2 6-6 6C11 36 4 29 4 20S11 4 20 4z" fill="#efe3c2"/><circle cx="12" cy="17" r="3" fill="#c8372a"/><circle cx="19" cy="11" r="3" fill="#e6ad2e"/><circle cx="27" cy="13" r="3" fill="#3d7f4f"/><circle cx="12" cy="26" r="3" fill="#2a5d9f"/>'),
    svetla: g('<path d="M8 36V12a12 12 0 0 1 24 0v24z" fill="#c8372a"/><circle cx="14" cy="29" r="4" fill="#e6ad2e"/><circle cx="26" cy="29" r="4" fill="#e6ad2e"/><circle cx="20" cy="12" r="4" fill="#e6ad2e"/>'),
    houkat: g('<path d="M16 36V22h8v14z" fill="#c9a23a"/><path d="M13 22h14v-3H13z" fill="#c9a23a"/><path d="M18 26h4"/><path d="M20 19v-3"/><path d="M14 13c-3-1-3-5 0-6 1-3 6-3 7 0 3-2 7 0 6 3 3 1 2 5-1 5z" fill="#fffaf0"/><path d="M30 26h4M29 31l3 2M29 21l3-2"/>'),
    mavat: g('<path d="M13 36c-4-4-6-9-6-13V14a2 2 0 0 1 4 0v6V8a2 2 0 0 1 4 0v11V6a2 2 0 0 1 4 0v13V8a2 2 0 0 1 4 0v14l3-4a2 2 0 0 1 3 3l-5 9c-2 4-4 6-7 6z" fill="' + SKIN + '"/><path d="M31 6q3 3 2 7M34 4q4 5 2 10" />'),
  };

  // ---------- Zážitky ----------
  // how: "auto" = pozná se při chycení, "with" = kdo byl s námi, "weather" = počasí.
  function list() {
    return [
      { id: "prvni-ulovek", how: "auto", pict: "prvni", title: I.t("První úlovek"), sub: I.t("Úplně první známka v albu.") },
      { id: "vylet-vlakem", how: "auto", pict: "jizdenka", title: I.t("Výlet vlakem"), sub: I.t("Úlovek na výletě historickým vlakem.") },
      { id: "slavnost", how: "auto", pict: "vlajky", title: I.t("Na slavnosti"), sub: I.t("Úlovek na akci, kam mašinky vyjely.") },
      { id: "rano", how: "auto", pict: "rano", title: I.t("Ranní ptáče"), sub: I.t("Úlovek ráno před devátou.") },
      { id: "zima", how: "auto", pict: "zima", title: I.t("Zimní lovec"), sub: I.t("Úlovek v zimě.") },
      { id: "vanoce", how: "auto", pict: "vanoce", title: I.t("Vánoční mašinka"), sub: I.t("Úlovek o Vánocích.") },
      { id: "velky-den", how: "auto", pict: "velkyden", title: I.t("Velký lovecký den"), sub: I.t("Pět mašinek za jeden den.") },
      { id: "dve-mista", how: "auto", pict: "dvemista", title: I.t("Dvě místa za den"), sub: I.t("Lov na dvou místech v jeden den.") },
      { id: "zase-tady", how: "auto", pict: "zasetady", title: I.t("Zase tady"), sub: I.t("Návrat na známé místo z dřívějšího výletu.") },
      { id: "s-babickou", how: "with", pick: "babicka", pict: "babicka", label: I.t("Babička"), title: I.t("Lov s babičkou"), sub: I.t("Na výletě s babičkou.") },
      { id: "s-dedou", how: "with", pick: "deda", pict: "deda", label: I.t("Děda"), title: I.t("Lov s dědou"), sub: I.t("Na výletě s dědou.") },
      { id: "s-mamou", how: "with", pick: "mama", pict: "mama", label: I.t("Máma"), title: I.t("Lov s mámou"), sub: I.t("Na výletě s mámou.") },
      { id: "s-tatou", how: "with", pick: "tata", pict: "tata", label: I.t("Táta"), title: I.t("Lov s tátou"), sub: I.t("Na výletě s tátou.") },
      { id: "se-sourozencem", how: "with", pick: "sourozenec", pict: "sourozenec", label: I.t("Sourozenec"), title: I.t("Lov se sourozencem"), sub: I.t("Na výletě s bráchou nebo ségrou.") },
      { id: "s-kamaradem", how: "with", pick: "kamarad", pict: "kamarad", label: I.t("Kamarád"), title: I.t("Lov s kamarádem"), sub: I.t("Na výletě s kamarádem nebo kamarádkou.") },
      { id: "na-slunci", how: "weather", pick: "slunce", pict: "slunce", label: I.t("Slunce"), title: I.t("Sluníčkový lov"), sub: I.t("Lov za sluníčka.") },
      { id: "v-desti", how: "weather", pick: "dest", pict: "dest", label: I.t("Déšť"), title: I.t("Mašinka v dešti"), sub: I.t("Lov i v dešti.") },
      { id: "ve-snehu", how: "weather", pick: "snih", pict: "snih", label: I.t("Sníh"), title: I.t("Mašinka ve sněhu"), sub: I.t("Lov ve sněhu.") },
    ];
  }

  function byId(id) {
    var l = list();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  function key(id) {
    return PREFIX + id;
  }
  function isKey(k) {
    return typeof k === "string" && k.indexOf(PREFIX) === 0;
  }

  // Získané zážitky, od nejnovějšího: [{ m, at }]
  function earned(album) {
    var out = [];
    list().forEach(function (m) {
      if (album && album[key(m.id)]) out.push({ m: m, at: album[key(m.id)] });
    });
    return out.sort(function (a, b) {
      return a.at < b.at ? 1 : a.at > b.at ? -1 : 0;
    });
  }

  function isStampKey(k, locIds) {
    return (V ? V.isVehicleKey(k) : k.indexOf("v:") === 0) || locIds.indexOf(k) >= 0;
  }

  // Zážitky, které právě získal úlovek `catchKey` (album `before` je bez
  // něj, `after` s ním). `ctx`:
  //   at        čas úlovku (Date)
  //   places    id míst, kde se teď dá chytat (dítě je u nich)
  //   ride      true = je na trati výletního vlaku
  //   event     true = právě běží akce
  // Vrací seznam zážitků (bez těch, které už v albu jsou).
  function onCatch(before, after, ctx, vehicles, locIds) {
    before = before || {};
    locIds = locIds || [];
    var at = ctx.at || new Date();
    var got = [];
    function add(id) {
      if (!before[key(id)] && got.indexOf(id) < 0) got.push(id);
    }
    var hadAny = Object.keys(before).some(function (k) {
      return isStampKey(k, locIds);
    });
    if (!hadAny) add("prvni-ulovek");
    if (ctx.ride) add("vylet-vlakem");
    if (ctx.event) add("slavnost");
    if (at.getHours() < 9) add("rano");
    var mo = at.getMonth() + 1,
      day = at.getDate();
    if (mo === 12 || mo <= 2) add("zima");
    if (mo === 12 && day >= 24 && day <= 26) add("vanoce");

    if (V) {
      var today = V.localDay(at.toISOString());
      // Místa dřívějších úlovků podle deníku výletů (album bez tohoto
      // úlovku). U právě chycené mašinky platí, kde dítě opravdu je
      // (ctx.places), ne kde mašinka bydlí: Papoušek z muzea může jet
      // na výletní trati.
      var todayE = null;
      var earlier = {};
      V.diary(before, vehicles || [], locIds).forEach(function (e) {
        if (e.day === today) todayE = e;
        else if (e.day < today)
          e.places.forEach(function (p) {
            earlier[p] = true;
          });
      });
      var placesToday = {};
      (todayE ? todayE.places : []).forEach(function (p) {
        placesToday[p] = true;
      });
      (ctx.places || []).forEach(function (p) {
        placesToday[p] = true;
      });
      var nToday = 0;
      Object.keys(after || {}).forEach(function (k) {
        if (V.isVehicleKey(k) && V.localDay(after[k]) === today) nToday++;
      });
      if (nToday >= BIG_DAY) add("velky-den");
      if (Object.keys(placesToday).length >= 2) add("dve-mista");
      if (
        (ctx.places || []).some(function (p) {
          return earlier[p];
        })
      )
        add("zase-tady");
    }
    return got.map(byId);
  }

  // Volby na obrazovce „Hotovo“: kdo byl s námi, jaké je počasí.
  function picks(how) {
    return list().filter(function (m) {
      return m.how === how;
    });
  }

  // ---------- Úkoly po chycení ----------
  // mark = část obrázku mašinky, kterou kroužek ukáže (js/pictures.js spots).
  function tasks() {
    return [
      { id: "komin", pict: "komin", mark: "chimney", text: I.t("Najdi komín. Tudy jde ven kouř.") },
      { id: "kabina", pict: "kabina", mark: "cab", text: I.t("Najdi okno, kde sedí strojvůdce.") },
      { id: "tendr", pict: "tendr", mark: "tender", text: I.t("Najdi tendr. Vozí uhlí a vodu.") },
      { id: "sberac", pict: "sberac", mark: "panto", text: I.t("Najdi sběrač na střeše. Bere proud z drátu.") },
      { id: "kola", pict: "kola", mark: "wheels", text: I.t("Spočítej velká kola na jedné straně.") },
      { id: "cislo", pict: "cislo", text: I.t("Najdi na mašince její číslo.") },
      { id: "barva", pict: "barva", text: I.t("Jakou barvu má mašinka? Najdi kolem sebe něco stejně barevného.") },
      { id: "svetla", pict: "svetla", text: I.t("Kolik světel má mašinka vpředu?") },
      { id: "houkat", pict: "houkat", text: I.t("Zahoukej jako mašinka!") },
      { id: "mavat", pict: "mavat", text: I.t("Zamávej mašince na rozloučenou.") },
    ];
  }

  function hash(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  }

  // Úkol pro mašinku: vždy stejný pro stejnou mašinku (žádné losování).
  // `spots` = části, které obrázek mašinky umí ukázat (Pictures.spots);
  // úkol s kroužkem se nabídne, jen když ta část na obrázku je.
  function taskFor(v, spots) {
    spots = spots || {};
    var ok = tasks().filter(function (tk) {
      return !tk.mark || spots[tk.mark];
    });
    // Parní: nejradši komín nebo tendr, ty jsou vidět nejlíp.
    var pref = ok.filter(function (tk) {
      return tk.id === "komin" || tk.id === "tendr" || tk.id === "sberac";
    });
    var pool = pref.length && hash(v.id || "") % 2 === 0 ? pref : ok;
    return pool[hash((v.id || "") + "#") % pool.length];
  }

  // ---------- Řekni dítěti ----------
  // Pro rodiče: jedna věta, co dítěti o mašince říct, a jedna otázka, na
  // kterou se ho zeptat. Skládá se z ověřených dat (druh, přezdívka, rok
  // výroby), takže ji má každá mašinka a nic se nevymýšlí. Má-li otázka
  // odpověď, vrací ji v `answer` (rodič si ji rozklikne); otázky bez jedné
  // správné odpovědi (kam na výlet, jaká přezdívka) ji nemají.
  // Odkud má přezdívka jméno. Jen ověřené: většina podle sloupce
  // „Vysvětlení“ v článku Seznam přezdívek českých a slovenských
  // železničních vozidel (cs.wikipedia.org, prosinec 2026); Kladno, Polaun
  // a Komárek podle článků Lokomotiva Kladno, Lokomotiva 404.0 a Parní vůz
  // M 124.0; Pětka, Jednička, Tisícovka a Osmsetdesítka podle čísla
  // (zdroje ve vehicles.json). Přezdívka, která tu není, se „proč“ neptá.
  // Kredenc chybí schválně: Wikipedie ho uvádí u M 131.1 a M 262.1, ne u M 262.0.
  function nickWhy(nick) {
    var w = {
      "Papoušek": I.t("Podle sytě modrého nátěru, jaký mají papoušci ara."),
      "Albatros": I.t("Podle ptáka albatrosa: měla být elegantní a rychlá jako on."),
      "Všudybylka": I.t("Bylo jich hodně a jezdily skoro všude."),
      "Kafemlejnek": I.t("Podle zvuku: při jízdě bublá, jako by říkala „ka-fe-me-lu“."),
      "Mikádo": I.t("Komín má tvar jako japonský dámský účes, kterému se říká mikádo."),
      "Heligón": I.t("Podle tvaru komína, připomíná hudební nástroj heligón."),
      "Velký Bejček": I.t("Na malých tratích byla silná jako býček."),
      "Kremák": I.t("Měla obrovský rošt na oheň, železničáři ho přirovnávali ke krematoriu."),
      "Štokr": I.t("Podle stokeru: přístroje, který do ohně sám přikládá uhlí. Byla mezi prvními, které ho měly."),
      "Němka": I.t("Postavili ji v Německu."),
      "Hrboun": I.t("Kotel se směrem ke kabině zvedá, takže má hrb."),
      "Ventilovka": I.t("Strojvedoucí u ní řídí sílu ventily."),
      "Čtyřkolák": I.t("Má čtyři hnané nápravy, tedy čtyři páry kol, které roztáčí pára."),
      "Rosnička": I.t("Podle zeleného nátěru, jako má žabka rosnička."),
      "Šlechtična": I.t("Byla to jedna z nejlepších lokomotiv, proto ta vznešená přezdívka."),
      "Komárek": I.t("Původní kotel pro něj vyrobila vídeňská firma Komarek."),
      "Kladno": I.t("Kladno je její jméno od roku 1855, dostala ho podle města Kladna. Jezdila na Buštěhradské dráze, která vozila hlavně uhlí."),
      "Polaun": I.t("Jméno dostala už v roce 1901: Polaun je německy Polubný, obec u Kořenova, kam vede ozubnicová trať."),
      "Prasátko": I.t("U části těchto mašinek připomíná otvor pro chladicí vzduch prasečí čumák. Podívejte se, jestli ho má i tahle."),
      "Hektor": I.t("Větším a silnějším mašinám se říká Velký Hektor, tahle menší je Malý Hektor."),
      "Karkulka": I.t("Podle červeného nátěru, jako má Karkulka."),
      "Pilštyk": I.t("Má motor od francouzské firmy Pielstick."),
      "Brejlovec": I.t("Přední okna jsou vystouplá a vypadají jako brýle."),
      "Bardotka": I.t("Z boku má vypouklé tvary, které železničářům připomínaly herečku Brigitte Bardot."),
      "Čmelák": I.t("Ruské označení tohoto typu je ČME3. Čte se to skoro jako čmelák."),
      "Sergej": I.t("Je to ruské jméno. Mašinu postavili v Sovětském svazu."),
      "Bobina": I.t("Podle toho, jak má nápravy: odborně se to píše Bo′Bo′."),
      "Šestikolák": I.t("Má šest náprav, tedy šest párů kol."),
      "Elinka": I.t("Podle elektrického pohonu."),
      "Rakušanka": I.t("Pochází z Rakouska."),
      "Hurvínek": I.t("Má dřevěné lavice a světla, které připomínají loutku Hurvínka."),
      "Orchestrion": I.t("Vtip ze seriálu Chalupáři: jeden z prvních těchto motoráků prý nastartoval, až když někdo kopl do rozvaděče."),
      "Singrovka": I.t("Při jízdě zní jako šicí stroj značky Singer."),
      "Věžák": I.t("Strojvedoucí sedí ve vyvýšené kabině na střeše, jako ve věžičce."),
      "Osmsetdesítka": I.t("Podle nového čísla řady: dnes se tyto motoráky označují 810."),
      "Tisícovka": I.t("Podle čísla: celým jménem je 1435 EP 1000."),
      "Pětka": I.t("Podle čísla: v Mladějově jezdí jako lokomotiva číslo 5."),
      "Jednička": I.t("Podle čísla: v Mladějově je lokomotiva číslo 1."),
    }[nick];
    return w || "";
  }

  function tell(v, year) {
    var fact = {
      steam: I.t("Parní mašina jezdí na uhlí a vodu: oheň ohřeje vodu na páru a pára roztáčí kola."),
      diesel: I.t("Motorová lokomotiva má uvnitř velký motor na naftu, jako má auto, jen mnohem větší."),
      railcar: I.t("Motorák je vagon s vlastním motorem, takže lokomotivu nepotřebuje."),
      electric: I.t("Elektrická lokomotiva jezdí na elektřinu, kterou většinou bere z drátu nad tratí."),
    }[v.kind];
    var built = parseInt(v.built, 10);
    var why = v.nickname ? nickWhy(v.nickname) : "";
    var ask,
      answer = "";
    if (why) {
      ask = I.t("Proč jí asi říkají {nickname}?", { nickname: v.nickname });
      answer = why;
    } else if (built && year && year - built >= 10) {
      ask = I.t("Postavili ji v roce {year}. Byl už tehdy na světě někdo z naší rodiny?", { year: built });
      answer = I.t("Je jí {n} let. Kdo z rodiny je starší?", { n: year - built });
    } else if (v.state === "operational") ask = I.t("Kam bychom se s ní vydali na výlet?");
    else if (v.nickname) ask = I.t("Říká se jí {nickname}. Jakou přezdívku bychom jí dali my?", { nickname: v.nickname });
    else ask = I.t("Jakou přezdívku jí vymyslíme?");
    return { fact: fact || "", ask: ask, answer: answer };
  }

  var api = {
    tell: tell,
    nickWhy: nickWhy,
    PREFIX: PREFIX,
    PICTS: PICTS,
    list: list,
    byId: byId,
    key: key,
    isKey: isKey,
    earned: earned,
    onCatch: onCatch,
    picks: picks,
    tasks: tasks,
    taskFor: taskFor,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LM_MOMENTS = api;
})(this);
