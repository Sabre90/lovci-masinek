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
  ];

  var DEFAULTS = {
    steam: { shape: "steamTank", livery: "black" },
    diesel: { shape: "hoodCab", livery: "greenCream" },
    electric: { shape: "box", livery: "blue", nose: "flat", panto: true },
    railcar: { shape: "railcar", livery: "redCream" },
  };

  function lookFor(v) {
    var look = null;
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][0].test(v.number || "")) {
        look = RULES[i][1];
        break;
      }
    }
    look = assign({}, look || DEFAULTS[v.kind] || DEFAULTS.steam);
    if (v.look) {
      var o = v.look;
      for (var k in o) if (k !== "livery") look[k] = o[k];
      if (typeof o.livery === "string") look.livery = o.livery;
      else if (o.livery) look.custom = o.livery;
    }
    var base = LIVERIES[look.livery] || LIVERIES[(DEFAULTS[v.kind] || DEFAULTS.steam).livery];
    look.colors = assign(assign({}, base), look.custom || {});
    if (!SHAPES[look.shape]) look.shape = (DEFAULTS[v.kind] || DEFAULTS.steam).shape;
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

  var SHAPES = {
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
      s += r(x0, 40, w, 5, col.accent, 0);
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

  // SVG obrázek mašinky. Pozadí kreslí CSS (papír), sem patří jen kolej a vozidlo.
  // opts.mark = část, kterou ukázat kroužkem ("chimney", "cab", "tender", "panto", "wheels").
  function svg(v, opts) {
    var look = lookFor(v);
    var body = SHAPES[look.shape](look.colors, look);
    var mark = opts && opts.mark ? spots(v)[opts.mark] : null;
    return (
      '<svg viewBox="0 0 120 72" class="vpic-svg" aria-hidden="true" focusable="false"' + (mark ? ' overflow="visible"' : "") + ">" +
      '<path d="M0 66h120" stroke="' + INK + '" stroke-width="2.5"/>' +
      '<path d="M6 69h8M24 69h8M42 69h8M60 69h8M78 69h8M96 69h8" stroke="' + INK + '" stroke-width="2" opacity=".35"/>' +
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

  var api = { svg: svg, spots: spots, lookFor: lookFor, LIVERIES: LIVERIES, SHAPES: SHAPES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Pictures = api;
})(this);
