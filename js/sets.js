// Sady a odznaky: „Všechny Kafemlejnky“, „10 parních mašinek“, „Celá Lužná“…
// Čistá logika bez DOM, aby šla testovat: node tools/test-sets.js
//
// Sady se počítají z dat (vehicles.json, locations.json), takže každá nová
// mašinka nebo přezdívka se do nich sama přidá. Odznak se nikam neukládá:
// plyne z alba, takže funguje i po přihlášení na jiném telefonu.
(function (root) {
  "use strict";

  var V = root.LM_VEHICLES || (typeof require === "function" ? require("./vehicles.js") : null);
  // Texty česky, jiný jazyk přes js/i18n.js (sady se staví v jazyce, který
  // je zrovna zvolený; generátor nahrávek je staví pro každý jazyk zvlášť).
  var I = root.LM_I18N || (typeof require === "function" ? require("./i18n.js") : null);

  // Stupně „kolik mašinek jednoho druhu“. Stupeň se nabídne, jen když
  // je v datech dost mašinek, aby šel splnit. Malé kroky (nejvýš o 5):
  // blízký cíl táhne víc než vzdálený (goal gradient, Kivetz 2006).
  var TIERS = [3, 6, 10, 15, 20, 25];
  var PLACE_TIERS = [3, 5, 10];
  var LEGEND_TIERS = [1, 3];
  var MIN_FAMILY = 2; // přezdívka sdílená aspoň dvěma mašinkami = rodina
  var MIN_PLACE = 3; // místo s aspoň třemi mašinkami = sada „celé místo“
  // Velká rodina nebo místo (víc než SMALL mašinek) se rozdělí na malé
  // kroky po STEP (5, 10, 15…) a na konci celá sada. Další krok se ukáže,
  // až je předchozí hotový, takže dítě má před sebou vždy malou sadu.
  var SMALL = 6;
  var STEP = 5;

  // Druhy: motorák (railcar) má vlastní odznak, motorová lokomotiva vlastní.
  var KIND_TEXT = {
    steam: { title: "Parní lovec", one: "{n} parní mašinka", few: "{n} parní mašinky", many: "{n} parních mašinek" },
    diesel: { title: "Motorový lovec", one: "{n} motorová lokomotiva", few: "{n} motorové lokomotivy", many: "{n} motorových lokomotiv" },
    railcar: { title: "Lovec motoráků", one: "{n} motorák", few: "{n} motoráky", many: "{n} motoráků" },
    electric: { title: "Elektrický lovec", one: "{n} elektrická lokomotiva", few: "{n} elektrické lokomotivy", many: "{n} elektrických lokomotiv" },
  };
  // Aby test překladů (tools/test-i18n.js) viděl i texty z tabulky výše:
  // I.t("Parní lovec") I.t("Motorový lovec") I.t("Lovec motoráků") I.t("Elektrický lovec")
  // I.tn(n, "{n} parní mašinka") I.tn(n, "{n} motorová lokomotiva") I.tn(n, "{n} motorák") I.tn(n, "{n} elektrická lokomotiva")
  // Pro obrázek na odznaku: známá mašinka daného druhu, když v datech je.
  var KIND_FACE = { steam: "477-043", diesel: "t-435-0058", railcar: "m-131-1302", electric: "e-499-101" };

  function plural(n, t) {
    return I.tn(n, t.one, t.few, t.many);
  }

  function count(n) {
    return I.tn(n, "{n} mašinka", "{n} mašinky", "{n} mašinek");
  }

  function toneOfKind(k) {
    return k === "railcar" ? "diesel" : k;
  }

  // Obrázek na odznak: preferovaná mašinka, jinak první s přezdívkou, jinak první.
  function face(list, prefer, place) {
    for (var i = 0; i < list.length; i++) if (list[i].id === prefer) return list[i].id;
    // U místa radši mašinka, která bydlí jen tam (pozná se podle ní).
    for (var h = 0; h < list.length; h++) if (place && (list[h].places || []).length === 1 && list[h].nickname) return list[h].id;
    for (var j = 0; j < list.length; j++) if (list[j].nickname) return list[j].id;
    return list.length ? list[0].id : null;
  }

  function ids(list) {
    return list.map(function (v) {
      return v.id;
    });
  }

  // Kroky velké sady: 5, 10, 15… (poslední krok aspoň 2 před celou sadou).
  function steps(goal) {
    var out = [];
    if (goal <= SMALL) return out;
    for (var n = STEP; n <= goal - 2; n += STEP) out.push(n);
    return out;
  }

  // Přidá sadu a před ni její malé kroky; všechny sdílejí `ladder`
  // a mají `tier`, celá sada si nechává své id (odznaky se neukládají,
  // ale ať se id nemění).
  function pushLadder(sets, full, stepSub) {
    var st = steps(full.goal);
    if (!st.length) {
      sets.push(full);
      return;
    }
    st.forEach(function (n, i) {
      var step = {};
      Object.keys(full).forEach(function (k) {
        step[k] = full[k];
      });
      step.id = full.id + ":" + n;
      step.sub = stepSub(n);
      step.goal = n;
      step.tier = i + 1;
      step.ladder = full.id;
      sets.push(step);
    });
    full.tier = st.length + 1;
    full.ladder = full.id;
    sets.push(full);
  }

  // Seznam všech sad. Každá má: id, group, title, sub, goal, tone,
  // icon ({ vehicle: id } nebo { art: "museum" | "star" }) a members
  // (id mašinek, které se do ní počítají; u výletníka null = počítají se místa).
  function build(vehicles, locById) {
    locById = locById || {};
    var sets = [];

    // 1) Rodiny podle přezdívky: všechny Kafemlejnky, všechny Orchestriony…
    var fam = {};
    var famOrder = [];
    vehicles.forEach(function (v) {
      if (!v.nickname) return;
      if (!fam[v.nickname]) {
        fam[v.nickname] = [];
        famOrder.push(v.nickname);
      }
      fam[v.nickname].push(v);
    });
    famOrder
      .filter(function (n) {
        return fam[n].length >= MIN_FAMILY;
      })
      .sort(function (a, b) {
        return fam[b].length - fam[a].length || a.localeCompare(b, "cs");
      })
      .forEach(function (n) {
        var list = fam[n];
        pushLadder(sets, {
          id: "rodina:" + n,
          group: "family",
          title: n,
          proper: true, // jméno (přezdívka) se nepřekládá, hlas ho čte česky
          sub: I.t("Celá rodina: {count}", { count: count(list.length) }),
          goal: list.length,
          tone: toneOfKind(list[0].kind),
          icon: { vehicle: list[0].id },
          members: ids(list),
        }, function (k) {
          return I.t("Z rodiny: {count}", { count: count(k) });
        });
      });

    // 2) Kolik mašinek jednoho druhu: 3, 10, 25 parních…
    ["steam", "diesel", "railcar", "electric"].forEach(function (k) {
      var list = vehicles.filter(function (v) {
        return v.kind === k;
      });
      var t = KIND_TEXT[k];
      TIERS.forEach(function (n, i) {
        if (list.length < n) return;
        sets.push({
          id: "druh:" + k + ":" + n,
          group: "kind",
          title: I.t(t.title),
          sub: plural(n, t),
          goal: n,
          tier: i + 1,
          tone: toneOfKind(k),
          icon: { vehicle: face(list, KIND_FACE[k]) },
          members: ids(list),
        });
      });
    });

    // 3) Celé místo: všechny mašinky, které bydlí v Lužné, na Posázavském motoráčku…
    var byPlace = {};
    var placeOrder = [];
    vehicles.forEach(function (v) {
      (v.places || []).forEach(function (p) {
        if (!byPlace[p]) {
          byPlace[p] = [];
          placeOrder.push(p);
        }
        byPlace[p].push(v);
      });
    });
    // Jízdy se stejnou partou mašinek (Rakovnický, Kokořínský… rychlík)
    // by daly stejný odznak několikrát; počítá se jen první z nich.
    var seenTeam = {};
    placeOrder
      .filter(function (p) {
        if (byPlace[p].length < MIN_PLACE || !locById[p]) return false;
        var team = ids(byPlace[p]).sort().join(",");
        if (seenTeam[team]) return false;
        seenTeam[team] = true;
        return true;
      })
      .sort(function (a, b) {
        return byPlace[b].length - byPlace[a].length;
      })
      .forEach(function (p) {
        var list = byPlace[p];
        pushLadder(sets, {
          id: "misto:" + p,
          group: "place",
          title: locById[p].name,
          proper: true,
          sub: I.t("Všechny odsud: {count}", { count: count(list.length) }),
          goal: list.length,
          tone: "museum",
          place: p,
          icon: { vehicle: face(list, null, true) },
          members: ids(list),
        }, function (k) {
          return I.t("Odsud: {count}", { count: count(k) });
        });
      });

    // 4) Výletník: mašinky z různých míst (nebo razítka míst).
    var nPlaces = Object.keys(locById).length;
    PLACE_TIERS.forEach(function (n, i) {
      if (nPlaces < n) return;
      sets.push({
        id: "vylet:" + n,
        group: "trips",
        title: I.t("Výletník"),
        sub: I.tn(n, "{n} různé místo", "{n} různá místa", "{n} různých míst"),
        goal: n,
        tier: i + 1,
        tone: "museum",
        icon: { art: "museum" },
        members: null,
      });
    });

    // 5) Legendární lovec: mašinky, které jezdí jen na akcích.
    if (V) {
      var legends = vehicles.filter(function (v) {
        return V.rarity(v, locById) === "legendary";
      });
      LEGEND_TIERS.forEach(function (n, i) {
        if (legends.length < n) return;
        sets.push({
          id: "legenda:" + n,
          group: "legend",
          title: I.t("Legendární lovec"),
          sub: I.tn(n, "{n} legendární mašinka", "{n} legendární mašinky", "{n} legendárních mašinek"),
          goal: n,
          tier: i + 1,
          tone: "gold",
          icon: { art: "star" },
          members: ids(legends),
        });
      });
    }
    return sets;
  }

  function vehicleKey(id) {
    return V ? V.key(id) : "v:" + id;
  }

  // Místa, kde dítě už lovilo: razítka míst a domovy chycených mašinek,
  // které bydlí jen na jednom místě (u ostatních nevíme, kde je chytilo).
  function placesVisited(album, vehicles, locById) {
    var seen = {};
    Object.keys(album || {}).forEach(function (k) {
      if (locById[k]) seen[k] = true;
    });
    vehicles.forEach(function (v) {
      if (album[vehicleKey(v.id)] && v.places && v.places.length === 1 && locById[v.places[0]]) seen[v.places[0]] = true;
    });
    return Object.keys(seen);
  }

  // { got, goal, done, caught: [id chycených členů] }
  function progress(set, album, vehicles, locById) {
    album = album || {};
    var got;
    var caughtIds = [];
    if (set.members) {
      set.members.forEach(function (id) {
        if (album[vehicleKey(id)]) caughtIds.push(id);
      });
      got = caughtIds.length;
    } else {
      got = placesVisited(album, vehicles || [], locById || {}).length;
    }
    var shown = Math.min(got, set.goal);
    return { got: shown, goal: set.goal, done: shown >= set.goal, caught: caughtIds };
  }

  // Odznaky, které úlovek právě dokončil (porovnání alba před a po).
  function newlyDone(sets, before, after, vehicles, locById) {
    return sets.filter(function (s) {
      return !progress(s, before, vehicles, locById).done && progress(s, after, vehicles, locById).done;
    });
  }

  function ladderOf(set) {
    return set.ladder || set.id.split(":").slice(0, -1).join(":");
  }

  // Sady, které dítě vidí: všechny bez stupňů, hotové stupně a z každého
  // žebříčku jen nejnižší nesplněný. Další kroky se dopředu neukazují
  // (žádné nekonečné úrovně), přijdou, až je ten předchozí hotový.
  // Vrací řádky { set, p, i } v pořadí dat.
  function visible(sets, album, vehicles, locById) {
    var rows = sets.map(function (s, i) {
      return { set: s, p: progress(s, album, vehicles, locById), i: i };
    });
    var shownTier = {};
    return rows.filter(function (r) {
      if (!r.set.tier || r.p.done) return true;
      var g = ladderOf(r.set);
      if (shownTier[g]) return false;
      shownTier[g] = true;
      return true;
    });
  }

  // Pořadí na stránce alba: hotové odznaky, pak ty nejblíž splnění.
  function ordered(sets, album, vehicles, locById) {
    var rows = visible(sets, album, vehicles, locById);
    rows.sort(function (a, b) {
      if (a.p.done !== b.p.done) return a.p.done ? -1 : 1;
      var ra = a.p.got / a.p.goal;
      var rb = b.p.got / b.p.goal;
      if (ra !== rb) return rb - ra;
      return a.i - b.i;
    });
    return rows;
  }

  var api = {
    TIERS: TIERS,
    build: build,
    progress: progress,
    newlyDone: newlyDone,
    ordered: ordered,
    visible: visible,
    placesVisited: placesVisited,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LM_SETS = api;
})(this);
