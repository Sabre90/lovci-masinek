// Kreslené obrázky jednotlivých mašinek (pro děti, které ještě neumí číst).
// Čistá logika bez DOM: vrací text SVG. Test: node tools/test-pictures.js
//
// Každá mašinka dostane tvar podle své řady (parní s tendrem, parní
// tendrovka, motorová s kabinou uprostřed, motorák…) a barvy podle svého
// skutečného nátěru. Pravidla podle řady jsou v RULES níž; konkrétní
// mašinku jde upřesnit polem "look" ve vehicles.json, např.
//   "look": { "shape": "steamTank", "livery": "green" }
// nebo vlastními barvami "look": { "livery": { "body": "#2a5d9f" } }.
// Neznámé řady dostanou výchozí tvar a nátěr podle druhu (kind).
(function (root) {
  "use strict";

  var INK = "#22232e";
  var CREAM = "#efe3c2";
  var RED = "#c8372a";
  var BLACK = "#3b3d4a"; // „černá“ mašina: o kousek světlejší než obrys, aby obrys byl vidět
  var GREY = "#9a97a0";

  // Nátěry. body = skříň/kotel, accent = pruh, frame = rám/pojezd, wheels = kola, roof = střecha.
  var LIVERIES = {
    // ČSD parní standard: černá s červeným pojezdem a koly
    black: { body: BLACK, accent: RED, frame: RED, wheels: RED, roof: INK },
    // Mikádo 387.0, Rosnička 464.202: zelená s červeným pojezdem
    green: { body: "#3d7f4f", accent: CREAM, frame: RED, wheels: RED, roof: INK },
    // Albatros 498: modrobílá s červeným pojezdem (Vilém Kreibich)
    albatros: { body: "#2a5d9f", accent: "#f4f1e8", frame: RED, wheels: RED, roof: INK },
    // Papoušek 477.0: modrý kotel, budka i nádrže, červený pojezd, červenobílé doplňky
    papousek: { body: "#2f6fb5", accent: "#f4f1e8", frame: RED, wheels: RED, roof: INK, stripe2: RED },
    // motoráky a motorové lokomotivy ČSD: červená s krémovým pruhem
    redCream: { body: RED, accent: CREAM, frame: INK, wheels: BLACK, roof: GREY },
    // Hurvínek M 131.1: vínově červená skříň, stříbrnošedá střecha
    wine: { body: "#8e2b32", accent: CREAM, frame: INK, wheels: BLACK, roof: "#c4c2c8" },
    // Hektor T 435.0: tmavomodrá s krémovou
    blueCream: { body: "#2a4f8a", accent: CREAM, frame: INK, wheels: BLACK, roof: GREY },
    // Sergej T 679.1: zelená se žlutým pruhem
    greenYellow: { body: "#3d7f4f", accent: "#e6ad2e", frame: INK, wheels: BLACK, roof: GREY },
    // obecná motorová (zelená jako značka motorových v appce)
    greenCream: { body: "#3d7f4f", accent: CREAM, frame: INK, wheels: BLACK, roof: GREY },
    // obecná elektrická (modrá)
    blue: { body: "#2a5d9f", accent: CREAM, frame: INK, wheels: BLACK, roof: GREY },
    brownCream: { body: "#7a3b2a", accent: CREAM, frame: INK, wheels: BLACK, roof: GREY },
    yellow: { body: "#e6ad2e", accent: INK, frame: INK, wheels: BLACK, roof: GREY },
    // řada 714 („Veselá kráva“): tovární fialová RAL 4005, šedý rám RAL 7024
    purpleGrey: { body: "#6c4a7a", accent: "#c9c4cf", frame: "#474a51", wheels: BLACK, roof: "#474a51" },
    // Hydra M 296.2 / 854.225: původní nátěr, červený spodek, krémový vršek, černé pruhy
    hydra: { body: CREAM, lower: RED, accent: INK, frame: INK, wheels: BLACK, roof: GREY },
  };

  // Pravidla podle čísla (první shoda vyhrává). shape viz SHAPES.
  var RULES = [
    // --- parní ---
    [/^I\.103/, { shape: "steamOld", livery: "green" }],
    [/^477\./, { shape: "steamTankBig", livery: "papousek", deflectors: true }],
    [/^498\./, { shape: "steamTender", livery: "albatros", deflectors: true }],
    [/^387\./, { shape: "steamTender", livery: "green" }],
    [/^464\.2/, { shape: "steamTankBig", livery: "green", deflectors: true }],
    [/^464\./, { shape: "steamTankBig", livery: "black" }],
    [/^475\./, { shape: "steamTender", livery: "black", deflectors: true }],
    [/^556\./, { shape: "steamTender", livery: "black", deflectors: true }],
    [/^(354|375|252|414|434|534|555)\./, { shape: "steamTender", livery: "black" }],
    [/^(423|422|431|433|403)\./, { shape: "steamTankBig", livery: "black" }],
    [/^404\./, { shape: "steamTankBig", livery: "black" }],
    [/^U ?57/, { shape: "steamTank", livery: "black", narrow: true }],
    [/^U ?46/, { shape: "steamTank", livery: "black", narrow: true }],
    [/^(ČKD|Henschel|Wolf|Krauss|BS 80|900 BS)/, { shape: "steamTank", livery: "black", narrow: true }],
    // --- motorové ---
    [/^T 478\.[12]/, { shape: "box", livery: "redCream", nose: "round" }],
    [/^T 478\.3/, { shape: "box", livery: "redCream", nose: "glasses" }],
    [/^T 679/, { shape: "box", livery: "greenYellow", nose: "flat" }],
    [/^T 435/, { shape: "centerCab", livery: "blueCream" }],
    [/^T 444/, { shape: "centerCab", livery: "redCream" }],
    [/^T 426/, { shape: "centerCab", livery: "redCream" }],
    [/^T (466|448|669)/, { shape: "hoodCab", livery: "redCream" }],
    // 714 = přestavba 735: dlouhá kapota, věžová kabina blíž kratšímu konci (atlaslokomotiv.net)
    [/^714\./, { shape: "hoodCab", livery: "purpleGrey" }],
    [/^(T (211|212|334)|70[02]\.|710\.)/, { shape: "shunter", livery: "redCream" }],
    [/^LD ?2/, { shape: "shunter", livery: "greenCream" }],
    [/^T (47|36|29)\./, { shape: "shunter", livery: "greenCream", narrow: true }],
    [/^BNE 50 \(modrá/, { shape: "shunter", livery: "blue", narrow: true }],
    [/^BNE 50/, { shape: "shunter", livery: "greenCream", narrow: true }],
    [/^BN/, { shape: "shunter", livery: "yellow", narrow: true }],
    // --- elektrické ---
    [/^E 499/, { shape: "box", livery: "blue", nose: "flat", panto: true }],
    [/^E 669/, { shape: "centerCab", livery: "brownCream", panto: true }],
    [/^E 212/, { shape: "shunter", livery: "blue" }],
    [/^(E127|17E)/, { shape: "mine", livery: "yellow" }],
    [/^Siemens/, { shape: "mine", livery: "blue", pole: true }],
    [/^M 400/, { shape: "railcar", livery: "redCream", panto: true, axles: 2 }],
    // --- motoráky ---
    [/^M 124/, { shape: "railcar", livery: "brownCream", chimney: true, axles: 2 }],
    [/^M 131/, { shape: "railcar", livery: "wine", axles: 2, short: true }],
    [/^M 120/, { shape: "railcar", livery: "redCream", tower: true, axles: 2 }],
    [/^(M 152|810\.)/, { shape: "railcar", livery: "redCream", axles: 2 }],
    [/^M (240|262|286)/, { shape: "railcar", livery: "redCream" }],
    [/^(M 296|85[24]\.)/, { shape: "railcar", livery: "hydra" }],
  ];

  var DEFAULTS = {
    steam: { shape: "steamTank", livery: "black" },
    diesel: { shape: "hoodCab", livery: "greenCream" },
    electric: { shape: "box", livery: "blue", nose: "flat", panto: true },
    railcar: { shape: "railcar", livery: "redCream" },
  };

  // Pojezd parních lokomotiv ČSD. Počet spřažených (velkých) kol je přímo
  // v čísle řady: první číslice (475 = 4 spřažené nápravy). Druhá číslice dává
  // rychlost ((n+3)×10 km/h) a z ní velikost kol. Běhouny vpředu/vzadu a jestli
  // jde o tendrovku podle de.wikipedia „Liste in Tschechien vorhandener
  // Dampflokomotiven“ (Achsfolge, „t“ = tendrovka). Neznámé řady: bez běhounů, tendrovka.
  var GEAR = [
    [/^252\./, { lead: 2, trail: 0 }],
    [/^322\./, { lead: 0, trail: 0 }],
    [/^354\.1/, { lead: 2, trail: 1, tank: true }],
    [/^354\.7/, { lead: 1, trail: 1 }],
    [/^375\./, { lead: 1, trail: 2, hump: true }],
    [/^387\./, { lead: 2, trail: 1 }],
    [/^404\./, { lead: 0, trail: 1, tank: true }],
    [/^414\./, { lead: 0, trail: 0 }],
    [/^434\./, { lead: 1, trail: 0 }],
    [/^(423|431|433)\./, { lead: 1, trail: 1, tank: true }],
    [/^(464|477)\./, { lead: 2, trail: 2, tank: true }],
    [/^475\./, { lead: 2, trail: 1 }],
    [/^498\./, { lead: 2, trail: 2 }],
    [/^(534|555|556)\./, { lead: 1, trail: 0 }],
    // Maďarka 331.0 = MÁV 375, 1'C1' tendrovka
    [/^331\./, { lead: 1, trail: 1, tank: true }],
    // průmyslové ČKD: typ BS 200 = B (213.9), CS 400 = C (312.3, 313.9); písmeno typu = počet
    // spřažených náprav, stejně jako číslo řady (EP 1000 má podle Společnosti železniční pět).
    // Zdroje: kudyznudy.cz (213.901 BS 200), novinky.cz (313.902 1435 CS 400), zubacka.cz (312.3629 CS 400).
    // Pozor: stránka zubacka.cz píše u 312.3629 „0-4-0 (řada B)“, typ CS 400 i číslo řady ale říkají C.
    [/^(213\.9|312\.3|313\.9)/, { lead: 0, trail: 0, tank: true }],
    // ověřené tendrovky bez běhounů (C, D) podle téhož seznamu
    [/^(310\.0|313\.4|314\.3|403\.3|422\.0)/, { lead: 0, trail: 0, tank: true }],
    // ostatní: jen odhad z čísla řady (počet spřažených kol), běhouny neověřené
    [/^\d{3}\./, { lead: 0, trail: 0, tank: true, guess: true }],
  ];
  // poloměr velkých kol podle rychlosti řady
  var DRIVER_R = [6, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 9.5];

  function gearFor(number) {
    for (var i = 0; i < GEAR.length; i++) {
      if (GEAR[i][0].test(number)) {
        var g = assign({}, GEAR[i][1]);
        g.drivers = g.drivers || +number[0];
        g.dr = DRIVER_R[+number[1]];
        return g.drivers >= 1 && g.drivers <= 5 ? g : null;
      }
    }
    return null;
  }

  function lookFor(v) {
    var look = null;
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][0].test(v.number || "")) {
        look = RULES[i][1];
        break;
      }
    }
    var generic = !look; // žádné pravidlo pro řadu = obecný obrázek podle druhu
    look = assign({}, look || DEFAULTS[v.kind] || DEFAULTS.steam);
    if (v.look) {
      generic = false;
      var o = v.look;
      for (var k in o) if (k !== "livery") look[k] = o[k];
      if (typeof o.livery === "string") look.livery = o.livery;
      else if (o.livery) look.custom = o.livery;
    }
    // parní ČSD řady kreslíme podle skutečného pojezdu (kromě úzkokolejek a ručního „look.shape“)
    if (v.kind === "steam" && !look.narrow && look.shape !== "steamOld" && !(v.look && v.look.shape)) {
      var g = gearFor(v.number || "");
      if (g) {
        generic = !!g.guess;
        look.shape = "steam";
        for (var gk in g) look[gk] = g[gk];
      }
    }
    var base = LIVERIES[look.livery] || LIVERIES[(DEFAULTS[v.kind] || DEFAULTS.steam).livery];
    look.colors = assign(assign({}, base), look.custom || {});
    if (!SHAPES[look.shape]) look.shape = (DEFAULTS[v.kind] || DEFAULTS.steam).shape;
    look.generic = generic; // true = obrázek není podle skutečné řady (tools/obrazky-obecne.js)
    return look;
  }

  function assign(a, b) {
    for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) a[k] = b[k];
    return a;
  }

  // ---------- kreslení ----------
  function r(x, y, w, h, fill, rx) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (rx ? ' rx="' + rx + '"' : "") + ' fill="' + fill + '"/>';
  }
  function p(d, fill) {
    return '<path d="' + d + '" fill="' + (fill || "none") + '"/>';
  }
  function c(x, y, rad, fill) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + rad + '" fill="' + fill + '"/>';
  }
  function win(x, y, w, h) {
    return r(x, y, w, h, "#fffaf0", 1.5);
  }
  function wheel(x, rad, fill, spokes) {
    var y = 64 - rad;
    var s = c(x, y, rad, fill);
    if (spokes) s += p("M" + (x - rad + 2) + " " + y + "h" + (rad * 2 - 4) + "M" + x + " " + (y - rad + 2) + "v" + (rad * 2 - 4));
    return s + c(x, y, Math.max(1.4, rad / 4), INK);
  }
  function bogie(x, col, rad) {
    rad = rad || 5;
    return r(x - 13, 51, 26, 6, INK, 1.5) + wheel(x - 7, rad, col.wheels) + wheel(x + 7, rad, col.wheels);
  }
  function panto(x) {
    return r(x - 8, 13, 16, 3, INK, 1) + p("M" + (x - 6) + " 13 L" + x + " 5 L" + (x + 6) + " 13M" + (x - 9) + " 4h18");
  }

  // Rozměry parní lokomotivy skládané z pojezdu (tvar "steam"). Plátno je
  // vysoké 72 a široké podle délky mašiny (nejméně 100), malé mašinky jsou
  // menší a stojí uprostřed, dlouhé (Albatros, Štokr) plátno prodlouží.
  function steamLayout(o) {
    var SM = 5, SP = 12, dp = o.dr * 2 + 3;
    var small = o.tank && o.drivers <= 3 && o.dr <= 7;
    var len = 6 + o.lead * SP + 3 + o.drivers * dp + o.trail * SP + (o.tank ? 16 : 8);
    var tenderAxles = o.drivers >= 4 ? 3 : 2;
    var tW = o.tank ? 0 : tenderAxles === 3 ? 40 : 30;
    var total = len + (tW ? tW + 4 : 0);
    var W = Math.max(100, Math.ceil(total + 8));
    var x0 = (W - total) / 2;
    var x = x0 + 6;
    var wheels = [];
    var i;
    for (i = 0; i < o.lead; i++) {
      wheels.push([x + SM, SM, false]);
      x += SP;
    }
    x += 3;
    var d0 = x + o.dr;
    for (i = 0; i < o.drivers; i++) {
      wheels.push([x + o.dr, o.dr, true]);
      x += dp;
    }
    var d1 = x - dp + o.dr;
    for (i = 0; i < o.trail; i++) {
      wheels.push([x + SM, SM, false]);
      x += SP;
    }
    var end = x0 + len;
    var cabW = small ? 20 : 24;
    var cabX = end - (o.tank ? 14 : 2) - cabW;
    var bTop = small ? 29 : 27;
    return {
      W: W, x0: x0, end: end, wheels: wheels, d0: d0, d1: d1, small: small,
      cabX: cabX, cabW: cabW, cabTop: small ? 15 : 18, bTop: bTop,
      tX: end + 4, tW: tW, tenderAxles: tenderAxles,
    };
  }

  var SHAPES = {
    // Parní lokomotiva podle skutečného pojezdu (viz GEAR a steamLayout)
    steam: function (col, o) {
      var L = steamLayout(o);
      var s = "";
      var x0 = L.x0, bTop = L.bTop, bH = 47 - bTop, i;
      if (L.tW) {
        s += r(L.tX, 28, L.tW, 26, col.body, 2) + r(L.tX, 24, L.tW, 5, INK, 1.5) + r(L.tX, 40, L.tW, 3, col.accent, 0);
        for (i = 0; i < L.tenderAxles; i++) s += wheel(L.tX + 7 + (i * (L.tW - 14)) / (L.tenderAxles - 1), 5, col.wheels);
        s += r(L.end - 1, 47, 6, 3, INK, 1); // spřáhlo
      }
      s += r(x0 + 2, 47, L.end - x0 - 2, 6, col.frame, 1.5); // rám
      s += r(x0 + 10, bTop, L.cabX - x0 - 8, bH, col.body, 9); // kotel
      s += r(x0 + 4, bTop, 12, bH, INK, 4); // dýmnice
      var chX = x0 + 7, chH = L.small ? 15 : 13;
      s += p("M" + (chX + 1) + " " + bTop + "V" + (bTop - chH) + "h8v" + chH + "z", INK) + r(chX - 1, bTop - chH - 3, 12, 4, INK, 1.5); // komín
      var mid = (x0 + 16 + L.cabX) / 2;
      if (o.hump) {
        // Hrboun: dva domy spojené trubkou do „hrbu“ na hřbetě kotle
        s += p("M" + (mid - 18) + " " + bTop + "c0-9 8-9 8-4h18c0-5 8-5 8 4z", col.body);
      } else {
        s += p("M" + (mid - 9) + " " + bTop + "c0-6 10-6 10 0z", col.body);
        if (!L.small) s += p("M" + (mid + 7) + " " + bTop + "c0-5 8-5 8 0z", col.body);
      }
      if (o.tank) {
        // boční nádrže a zásobník uhlí za budkou
        s += r(mid - 8, bTop + 4, L.cabX - mid + 8, bH - 4, col.body, 2) + r(mid - 8, 38, L.cabX - mid + 8, 3, col.accent, 0);
        if (col.stripe2) s += r(mid - 8, 41, L.cabX - mid + 8, 2.5, col.stripe2, 0);
        var bx = L.cabX + L.cabW;
        s += r(bx, 26, L.end - bx - 1, 21, col.body, 1.5) + r(bx, 23, L.end - bx - 1, 4, INK, 1);
      }
      s += r(L.cabX, L.cabTop, L.cabW, 47 - L.cabTop, col.body, 1.5) + r(L.cabX - 2, L.cabTop - 3, L.cabW + 4, 4, INK, 1.5) + win(L.cabX + 6, L.cabTop + 4, L.cabW - 12, 10); // budka
      if (col.stripe2) s += r(L.cabX, 38, L.cabW, 3, col.stripe2, 0);
      s += r(L.cabX, 35, L.cabW, 3, col.accent, 0);
      if (o.deflectors) s += p("M" + (x0 + 3) + " " + (bTop - 4) + "h5v" + (51 - bTop) + "h-5z", col.body); // kouřové plechy
      s += r(x0, 45, 4, 8, col.frame, 1);
      if (!L.tW) s += r(L.end, 45, 4, 8, col.frame, 1);
      for (i = 0; i < L.wheels.length; i++) s += wheel(L.wheels[i][0], L.wheels[i][1], col.wheels, L.wheels[i][2]);
      if (o.drivers > 1) s += p("M" + L.d0 + " " + (64 - o.dr + 3) + "H" + L.d1); // spojnice
      return s;
    },
    // Parní lokomotiva s vlečným tendrem (Albatros, Šlechtična, Štokr…)
    steamTender: function (col, o) {
      var s = "";
      s += r(86, 28, 28, 26, col.body, 2) + r(86, 24, 28, 5, INK, 1.5); // tendr + uhlí
      s += r(86, 40, 28, 3, col.accent, 0);
      s += r(4, 47, 84, 6, col.frame, 1.5); // rám
      s += r(14, 27, 54, 20, col.body, 9); // kotel
      s += r(8, 27, 12, 20, INK, 4); // dýmnice
      s += p("M14 27V13h8v14z", INK) + r(12, 10, 12, 4, INK, 1.5); // komín
      s += p("M34 27c0-6 10-6 10 0z", col.body) + p("M50 27c0-5 8-5 8 0z", col.body); // domy
      s += r(64, 18, 24, 29, col.body, 1.5) + r(62, 15, 28, 4, INK, 1.5) + win(70, 22, 11, 10); // budka
      if (col.stripe2) s += r(64, 38, 24, 3, col.stripe2, 0);
      s += r(64, 35, 24, 3, col.accent, 0);
      if (o.deflectors) s += p("M8 24h5v23H8z", col.body);
      s += r(2, 45, 4, 8, col.frame, 1); // nárazník
      s += wheel(16, 5, col.wheels) + wheel(34, 9, col.wheels, true) + wheel(54, 9, col.wheels, true) + wheel(73, 6, col.wheels);
      s += wheel(93, 5, col.wheels) + wheel(107, 5, col.wheels);
      s += p("M34 55h20");
      return s;
    },
    // Velká tendrovka (Papoušek, Velký Bejček, Rosnička…)
    steamTankBig: function (col, o) {
      var s = "";
      s += r(6, 47, 106, 6, col.frame, 1.5);
      s += r(18, 26, 58, 21, col.body, 9);
      s += r(12, 26, 12, 21, INK, 4);
      s += p("M17 26V12h8v14z", INK) + r(15, 9, 12, 4, INK, 1.5);
      s += p("M38 26c0-6 10-6 10 0z", col.body);
      s += r(34, 31, 40, 16, col.body, 2); // boční nádrže
      s += r(34, 38, 40, 3, col.accent, 0);
      if (col.stripe2) s += r(34, 41, 40, 2.5, col.stripe2, 0);
      s += r(74, 17, 24, 30, col.body, 1.5) + r(72, 14, 28, 4, INK, 1.5) + win(80, 21, 11, 10);
      s += r(74, 38, 24, 3, col.accent, 0);
      s += r(98, 26, 13, 21, col.body, 1.5) + r(98, 23, 13, 4, INK, 1); // zásobník uhlí
      if (o.deflectors) s += p("M12 23h5v24h-5z", col.body);
      s += r(3, 45, 4, 8, col.frame, 1) + r(111, 45, 4, 8, col.frame, 1);
      s += wheel(17, 5, col.wheels) + wheel(36, 8, col.wheels, true) + wheel(54, 8, col.wheels, true) + wheel(72, 8, col.wheels, true) + wheel(92, 5, col.wheels) + wheel(105, 5, col.wheels);
      s += p("M36 56h36");
      return s;
    },
    // Malá tendrovka (Kafemlejnek, Matylda, úzkokolejky…)
    steamTank: function (col, o) {
      var s = "";
      s += r(14, 47, 88, 6, col.frame, 1.5);
      s += r(24, 27, 52, 20, col.body, 9);
      s += r(18, 27, 12, 20, INK, 4);
      s += o.narrow ? p("M22 27V12h9v15z", INK) + p("M19 6h15l-3 6h-9z", INK) : p("M23 27V13h8v14z", INK) + r(21, 10, 12, 4, INK, 1.5);
      s += p("M44 27c0-6 10-6 10 0z", col.body);
      s += r(40, 31, 34, 16, col.body, 2) + r(40, 38, 34, 3, col.accent, 0);
      s += r(74, 17, 26, 30, col.body, 1.5) + r(72, 14, 30, 4, INK, 1.5) + win(81, 21, 12, 10);
      s += r(74, 38, 26, 3, col.accent, 0);
      s += r(11, 45, 4, 8, col.frame, 1) + r(101, 45, 4, 8, col.frame, 1);
      var w = o.narrow ? 6 : 8;
      s += wheel(36, w, col.wheels, true) + wheel(56, w, col.wheels, true) + wheel(76, w, col.wheels, true);
      s += p("M36 " + (64 - w) + "h40");
      return s;
    },
    // Nejstarší lokomotiva (Kladno 1855): vysoký nálevkový komín, velké kolo, nízký tendr
    steamOld: function (col) {
      var s = "";
      s += r(80, 34, 32, 20, col.body, 2) + r(80, 30, 32, 5, INK, 1.5);
      s += r(6, 47, 76, 6, col.frame, 1.5);
      s += r(16, 29, 52, 18, col.body, 8);
      s += p("M20 29V14h6v15z", INK) + p("M14 4h18l-5 10h-8z", INK);
      s += p("M40 29c0-7 10-7 10 0z", "#c9a23a");
      s += p("M66 47V20h12v27", col.body) + r(64, 18, 16, 3, INK, 1);
      s += r(3, 45, 4, 8, col.frame, 1);
      s += wheel(18, 7, col.wheels, true) + wheel(42, 11, col.wheels, true) + wheel(66, 7, col.wheels, true);
      s += wheel(89, 5, col.wheels) + wheel(103, 5, col.wheels);
      return s;
    },
    // Motorová / elektrická skříňová lokomotiva (Bardotka, Brejlovec, Sergej, Bobina)
    box: function (col, o) {
      var s = "";
      var body =
        o.nose === "round"
          ? "M8 51V30c0-8 6-12 14-12h76c8 0 14 4 14 12v21z"
          : o.nose === "glasses"
          ? "M8 51V28l8-10h88l8 10v23z"
          : "M8 51V20c0-1 1-2 2-2h100c1 0 2 1 2 2v31z";
      s += p(body, col.body);
      s += r(8, 39, 104, 5, col.accent, 0);
      s += p("M14 18h92", null);
      if (o.nose === "glasses") s += c(17, 27, 4, "#fffaf0") + c(103, 27, 4, "#fffaf0");
      else s += win(12, 23, 10, 9) + win(98, 23, 10, 9);
      // lokomotiva má na boku mřížky, ne okna pro cestující
      s += r(34, 23, 52, 12, "none", 1.5);
      for (var i = 0; i < 7; i++) s += p("M" + (40 + i * 7) + " 25v8");
      s += p("M27 22v17M93 22v17");
      if (o.panto) s += panto(40) + panto(80);
      s += bogie(30, col, 5) + bogie(90, col, 5);
      s += r(4, 45, 4, 6, INK, 1) + r(112, 45, 4, 6, INK, 1);
      return s;
    },
    // Kabina uprostřed, kapoty po stranách (Hektor, Karkulka, Šestikolák)
    centerCab: function (col, o) {
      var s = "";
      s += r(6, 46, 108, 5, col.frame, 1);
      s += r(10, 28, 38, 18, col.body, 3) + r(72, 28, 38, 18, col.body, 3);
      s += r(10, 38, 38, 4, col.accent, 0) + r(72, 38, 38, 4, col.accent, 0);
      s += p("M18 31v6M24 31v6M30 31v6M90 31v6M96 31v6M102 31v6");
      s += r(48, 16, 24, 30, col.body, 2) + r(46, 13, 28, 4, col.roof, 1.5) + win(52, 20, 16, 10);
      s += r(48, 38, 24, 4, col.accent, 0);
      if (o.panto) s += panto(60);
      s += bogie(28, col, 5) + bogie(92, col, 5);
      s += r(2, 43, 4, 7, INK, 1) + r(114, 43, 4, 7, INK, 1);
      return s;
    },
    // Kabina blíž jednomu konci, dlouhá kapota (Pilštyk, Čmelák)
    hoodCab: function (col) {
      var s = "";
      s += r(6, 46, 108, 5, col.frame, 1);
      s += r(10, 27, 66, 19, col.body, 3) + r(98, 30, 12, 16, col.body, 3);
      s += r(10, 38, 66, 4, col.accent, 0) + r(98, 38, 12, 4, col.accent, 0);
      s += p("M20 30v6M27 30v6M34 30v6M41 30v6M48 30v6");
      s += r(76, 15, 22, 31, col.body, 2) + r(74, 12, 26, 4, col.roof, 1.5) + win(80, 19, 14, 10);
      s += r(76, 38, 22, 4, col.accent, 0);
      s += bogie(28, col, 5) + bogie(92, col, 5);
      s += r(2, 43, 4, 7, INK, 1) + r(114, 43, 4, 7, INK, 1);
      return s;
    },
    // Malá posunovací (Prasátko, úzkorozchodné lokomotivky, akumulátorová)
    shunter: function (col, o) {
      var s = "";
      var w = o.narrow ? 6 : 7;
      s += r(14, 45, 92, 6, col.frame, 1);
      s += r(18, 28, 52, 17, col.body, 3) + r(18, 37, 52, 4, col.accent, 0);
      s += p("M28 31v5M35 31v5M42 31v5M49 31v5");
      s += r(70, 15, 30, 30, col.body, 2) + r(68, 12, 34, 4, col.roof, 1.5) + win(76, 19, 18, 10);
      s += r(70, 37, 30, 4, col.accent, 0);
      s += r(22, 22, 5, 6, INK, 1); // výfuk
      s += r(10, 43, 4, 7, INK, 1) + r(106, 43, 4, 7, INK, 1);
      s += wheel(38, w, col.wheels, true) + wheel(82, w, col.wheels, true);
      return s;
    },
    // Důlní / malá elektrická lokomotivka
    mine: function (col, o) {
      var s = "";
      s += r(22, 46, 76, 5, col.frame, 1);
      s += r(26, 24, 68, 22, col.body, 4) + r(26, 37, 68, 4, col.accent, 0);
      s += win(34, 28, 14, 8) + win(72, 28, 14, 8);
      if (o.pole) s += p("M60 24 L84 6") + c(84, 6, 2, INK);
      else s += r(40, 19, 40, 5, col.roof, 2);
      s += r(18, 44, 4, 6, INK, 1) + r(98, 44, 4, 6, INK, 1);
      s += wheel(42, 6, col.wheels, true) + wheel(78, 6, col.wheels, true);
      return s;
    },
    // Motorový vůz (Hurvínek, Orchestrion, Kredenc, Singrovka, Věžák…)
    railcar: function (col, o) {
      var s = "";
      var x0 = o.short ? 16 : 6,
        x1 = o.short ? 104 : 114;
      var w = x1 - x0;
      s += p("M" + x0 + " 51V24c0-5 3-8 8-8h" + (w - 16) + "c5 0 8 3 8 8v27z", col.body);
      s += p("M" + (x0 + 4) + " 17c4-5 8-5 12-5h" + (w - 32) + "c4 0 8 0 12 5z", col.roof);
      if (col.lower) s += p("M" + x0 + " 38h" + w + "v13h-" + w + "z", col.lower); // dvoubarevný nátěr: spodek jinou barvou
      s += r(x0, col.lower ? 36 : 40, w, col.lower ? 3 : 5, col.accent, 0);
      s += win(x0 + 4, 22, 9, 10) + win(x1 - 13, 22, 9, 10);
      var n = Math.floor((w - 40) / 13);
      var start = x0 + 20 + (w - 40 - n * 13) / 2;
      for (var i = 0; i < n; i++) s += win(start + i * 13, 22, 9, 10);
      s += r(x0 + 15, 22, 3, 29, INK, 0.5) + r(x1 - 18, 22, 3, 29, INK, 0.5); // dveře
      if (o.tower) s += r(52, 6, 16, 8, col.body, 2) + win(55, 8, 10, 4);
      if (o.chimney) s += p("M" + (x0 + 10) + " 12V2h6v10z", INK);
      if (o.panto) s += panto(60);
      if (o.axles === 2) {
        s += r(x0 + 12, 51, 18, 5, INK, 1.5) + r(x1 - 30, 51, 18, 5, INK, 1.5);
        s += wheel(x0 + 21, 6, col.wheels, true) + wheel(x1 - 21, 6, col.wheels, true);
      } else {
        s += bogie(x0 + 22, col, 5) + bogie(x1 - 22, col, 5);
      }
      s += r(x0 - 4, 44, 4, 6, INK, 1) + r(x1, 44, 4, 6, INK, 1);
      return s;
    },
  };

  // Kde na obrázku je komín, okno strojvůdce, tendr, sběrač a kola:
  // [cx, cy, rx, ry] pro kroužek u úkolu po chycení (js/moments.js).
  // Část, kterou tvar nemá, chybí, a úkol se pak nenabídne.
  var WHEELS_LONG = [60, 56, 56, 10];
  var SPOTS = {
    steam: function (o) {
      var L = steamLayout(o);
      var sp = {
        chimney: [L.x0 + 12, L.bTop - (L.small ? 10 : 9), 9, 10],
        cab: [L.cabX + L.cabW / 2, L.cabTop + 9, 9, 9],
        // jen velká (spřažená) kola, ať je spočítá
        wheels: [(L.d0 + L.d1) / 2, 64 - o.dr, (L.d1 - L.d0) / 2 + o.dr + 2, o.dr + 1],
      };
      if (L.tW) sp.tender = [L.tX + L.tW / 2, 37, L.tW / 2 + 2, 16];
      return sp;
    },
    steamTender: function () {
      return { chimney: [18, 16, 9, 10], cab: [75.5, 27, 9, 9], tender: [100, 37, 17, 16], wheels: WHEELS_LONG };
    },
    steamTankBig: function () {
      return { chimney: [21, 16, 9, 10], cab: [85.5, 26, 9, 9], wheels: WHEELS_LONG };
    },
    steamTank: function (o) {
      return { chimney: o.narrow ? [26.5, 12, 10, 10] : [27, 16, 9, 10], cab: [87, 26, 9, 9], wheels: [56, 56, 32, 10] };
    },
    steamOld: function () {
      return { chimney: [23, 11, 12, 10], cab: [72, 30, 9, 11], tender: [96, 42, 18, 14], wheels: [60, 56, 58, 12] };
    },
    box: function (o) {
      var s = { cab: [17, 27, 9, 9], wheels: [60, 57, 52, 9] };
      if (o.panto) s.panto = [40, 9, 12, 8];
      return s;
    },
    centerCab: function (o) {
      var s = { cab: [60, 25, 11, 9], wheels: [60, 57, 52, 9] };
      if (o.panto) s.panto = [60, 8, 12, 8];
      return s;
    },
    hoodCab: function () {
      return { cab: [87, 24, 10, 9], wheels: [60, 57, 52, 9] };
    },
    shunter: function () {
      return { cab: [85, 24, 12, 9], wheels: [60, 57, 30, 9] };
    },
    mine: function (o) {
      var s = { cab: [41, 32, 10, 8], wheels: [60, 57, 26, 8] };
      if (o.pole) s.panto = [80, 9, 9, 8];
      return s;
    },
    railcar: function (o) {
      var x0 = o.short ? 16 : 6;
      var s = { cab: [x0 + 8.5, 27, 9, 9], wheels: [60, 57, o.short ? 44 : 54, 8] };
      if (o.panto) s.panto = [60, 8, 12, 8];
      if (o.chimney) s.chimney = [x0 + 13, 7, 7, 8];
      return s;
    },
  };

  function spots(v) {
    var look = lookFor(v);
    return SPOTS[look.shape] ? SPOTS[look.shape](look) : {};
  }

  // ---------- kulisy míst ----------
  // Za mašinkou na obrázku místa stojí kulisa podle druhu místa. Jsou to
  // obecné kulisy (ne kresby skutečných budov), tlumené barvy a tenčí obrys,
  // ať mašinka zůstane hlavní. Druh místa: pole "scene" v locations.json,
  // jinak se pozná z názvu (sceneFor).
  var SCENE_RULES = [
    [/pomník|lokomotiva (adolf|bufan|ld2)|průmyslovka/i, "monument"],
    [/festival|parní sobota/i, "event"],
    [/zubačka|krušnohor|kozí dráha|malá morávka|orlických horách|jizerskohor/i, "mountains"],
    [/výtopn|depo\b|depo |depozitář|lužná/i, "depot"],
    [/úzkokolej|lesní|osoblaž|heřmanička|mladějov|zbýšov|řepařská/i, "forest"],
    [/muzeum|muzea|expozice|skanzen|museální/i, "museum"],
  ];
  var SCENES_LIST = ["museum", "depot", "mountains", "forest", "monument", "event", "hills"];

  function sceneFor(loc) {
    if (loc && loc.scene && SCENES_LIST.indexOf(loc.scene) >= 0) return loc.scene;
    var n = (loc && loc.name) || "";
    for (var i = 0; i < SCENE_RULES.length; i++) if (SCENE_RULES[i][0].test(n)) return SCENE_RULES[i][1];
    return "hills"; // trať
  }

  var SCENE_M = 130; // o kolik kulisa přesahuje mašinku na každou stranu (okraj ořízne rámeček)

  function sceneSVG(kind, W) {
    var L = -SCENE_M,
      R = W + SCENE_M,
      cx = W / 2,
      s = "",
      x,
      i,
      h;
    var house = function (x, w, h) {
      return p("M" + x + " 66V" + (66 - h) + "l" + w / 2 + " -8l" + w / 2 + " 8V66z", "#e4dccb") + r(x + w / 2 - 3, 72 - h, 6, 7, "#cfe0ea");
    };
    if (kind === "museum") {
      // hala muzea: štít s půlkulatým oknem, okna po stranách
      var hw = W / 2 + 40;
      s += r(cx - hw, 14, hw * 2, 52, "#e4dccb") + p("M" + (cx - hw - 4) + " 16L" + cx + " 2L" + (cx + hw + 4) + " 16z", "#c9c2b3");
      s += p("M" + (cx - 16) + " 30a16 16 0 0 1 32 0z", "#cfe0ea") + p("M" + cx + " 14v16M" + (cx - 11) + " 19l4 11M" + (cx + 11) + " 19l-4 11");
      for (x = cx + 26; x < cx + hw - 6; x += 13) s += r(x - 4, 20, 8, 12, "#cfe0ea", 1) + r(2 * cx - x - 4, 20, 8, 12, "#cfe0ea", 1);
    } else if (kind === "depot" || kind === "event") {
      // výtopna: cihlová budova s vysokými vraty, komín, vodojem
      var dw = W / 2 + 26;
      s += r(cx - dw, 16, dw * 2, 50, "#e7c7ad") + p("M" + (cx - dw - 4) + " 16h" + (dw * 2 + 8));
      for (x = cx - dw + 20; x <= cx + dw - 20; x += 38) s += p("M" + (x - 14) + " 66V28a14 10 0 0 1 28 0V66z", "#d2a98a");
      s += r(cx + dw - 22, 2, 7, 14, "#b98466");
      s += r(cx - dw - 30, 18, 16, 13, "#c9c2b3", 2) + p("M" + (cx - dw - 27) + " 31v35M" + (cx - dw - 17) + " 31v35");
    } else if (kind === "mountains") {
      s += p("M" + L + " 66L" + (cx - 70) + " 26L" + (cx - 40) + " 10L" + (cx - 10) + " 40L" + (cx + 22) + " 4L" + (cx + 70) + " 30L" + R + " 50V66z", "#d7e2cd");
      s += p("M" + (cx - 40) + " 10l-8 10l8-3l7 4zM" + (cx + 22) + " 4l-8 10l8-3l8 4z", "#fffaf0");
      s += p("M" + L + " 66Q" + (cx - 60) + " 36 " + cx + " 52T" + R + " 44V66z", "#bcd3a4");
    } else if (kind === "forest") {
      s += p("M" + L + " 66Q" + cx + " 30 " + R + " 50V66z", "#cfe0bb");
      for (x = L + 8, i = 0; x < R; x += 19, i++) {
        h = [34, 46, 30, 42, 38][i % 5];
        s += p("M" + x + " " + (66 - h) + "l9 " + h * 0.45 + "h-4l7 " + h * 0.4 + "h-24l7 " + -h * 0.4 + "h-4z", "#9cbf86");
      }
    } else if (kind === "monument") {
      for (x = L + 4, i = 0; x < R - 10; x += 26, i++) s += house(x, [22, 18, 20, 22][i % 4], [30, 38, 34, 26][i % 4]);
    } else {
      // trať krajinou: zvlněné kopce a pár stromků
      s += p("M" + L + " 66Q" + (cx - 80) + " 30 " + (cx - 10) + " 46T" + R + " 40V66z", "#d7e2cd");
      s += p("M" + L + " 66Q" + (cx - 20) + " 44 " + (cx + 60) + " 54T" + R + " 52V66z", "#bcd3a4");
      for (x = L + 30, i = 0; x < R; x += 46, i++) s += c(x, 44 + (i % 3) * 4, 6, "#9cbf86") + p("M" + x + " " + (50 + (i % 3) * 4) + "v6");
    }
    var out = '<g class="vpic-scene" stroke="' + INK + '" stroke-width="1.4" stroke-linejoin="round" opacity=".9">' + s + "</g>";
    if (kind === "event") {
      // praporky nad výtopnou
      var fl = p("M" + L + " 4Q" + cx + " 22 " + R + " 4"),
        cols = [RED, "#e6ad2e", "#2a5d9f", "#3d7f4f"],
        span = R - L;
      for (x = L + 10, i = 0; x < R; x += 14, i++) {
        var tt = (x - L) / span,
          y = 4 + 36 * tt * (1 - tt);
        fl += p("M" + (x - 4) + " " + y + "h8l-4 8z", cols[i % 4]);
      }
      out += '<g stroke="' + INK + '" stroke-width="1.2" stroke-linejoin="round">' + fl + "</g>";
    }
    return out;
  }

  // SVG obrázek mašinky. Pozadí kreslí CSS (papír), sem patří jen kolej a vozidlo.
  // opts.mark = část, kterou ukázat kroužkem ("chimney", "cab", "tender", "panto", "wheels").
  // opts.scene = kulisa místa za mašinkou (viz sceneFor); okraj ořízne obal s overflow: hidden.
  function svg(v, opts) {
    var look = lookFor(v);
    var body = SHAPES[look.shape](look.colors, look);
    var mark = opts && opts.mark ? spots(v)[opts.mark] : null;
    var scene = opts && opts.scene && SCENES_LIST.indexOf(opts.scene) >= 0 ? opts.scene : null;
    var W = look.shape === "steam" ? steamLayout(look).W : 120;
    var dash = "";
    for (var dx = 6; dx < W; dx += 18) dash += "M" + dx + " 69h8";
    return (
      '<svg viewBox="0 0 ' + W + ' 72" class="vpic-svg' + (scene ? " has-scene" : "") + '" aria-hidden="true" focusable="false"' + (mark || scene ? ' overflow="visible"' : "") + ">" +
      (scene ? sceneSVG(scene, W) : "") +
      '<path d="M0 66h' + W + '" stroke="' + INK + '" stroke-width="2.5"/>' +
      '<path d="' + dash + '" stroke="' + INK + '" stroke-width="2" opacity=".35"/>' +
      '<g stroke="' + INK + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' +
      body +
      "</g>" +
      (mark
        ? '<g class="vpic-mark" fill="none"><ellipse cx="' + mark[0] + '" cy="' + mark[1] + '" rx="' + (mark[2] + 3) + '" ry="' + (mark[3] + 3) +
          '" stroke="#fffaf0" stroke-width="5"/><ellipse cx="' + mark[0] + '" cy="' + mark[1] + '" rx="' + (mark[2] + 3) + '" ry="' + (mark[3] + 3) +
          '" stroke="' + INK + '" stroke-width="2.6" stroke-dasharray="5 3.5"/></g>'
        : "") +
      "</svg>"
    );
  }

  var api = { svg: svg, spots: spots, lookFor: lookFor, gearFor: gearFor, sceneFor: sceneFor, SCENES: SCENES_LIST, LIVERIES: LIVERIES, SHAPES: SHAPES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Pictures = api;
})(this);
