// Jednotlivé lokomotivy a motoráky (data/vehicles.json).
// Čistá logika bez DOM, aby šla testovat: node tools/test-vehicles.js
//
// Album (localStorage i Firestore albums/{uid}.caught) je jedna mapa
// klíč -> datum úlovku. Lokomotivy mají klíč "v:<id>", navštívená místa
// mají klíč rovný id místa. Starší alba (z doby, kdy se chytala místa)
// tak zůstávají platná beze změny: jejich záznamy jsou razítka míst.
(function (root) {
  "use strict";

  var PREFIX = "v:";
  var KINDS = ["steam", "diesel", "electric", "railcar"];
  var STATES = ["operational", "repair", "static"];
  var RANK = { common: 1, rare: 2, legendary: 3 };
  var NAMES = ["", "common", "rare", "legendary"];
  var PLACE_RANK = { permanent: 1, seasonal: 2, byArrangement: 2, eventOnly: 3 };

  function key(v) {
    return PREFIX + (typeof v === "string" ? v : v.id);
  }
  function isVehicleKey(k) {
    return k.indexOf(PREFIX) === 0;
  }
  function idFromKey(k) {
    return k.slice(PREFIX.length);
  }

  // Vzácnost plyne z toho, jak snadno lokomotivu potkáš:
  // vystavená v muzeu, které má otevřeno denně = běžná; v sezóně nebo po
  // domluvě = vzácná; jen na akcích (nebo bez veřejného místa) = legendární.
  // Provozní lokomotiva často odjíždí na jízdy, proto je aspoň vzácná.
  function rarity(v, locById) {
    var base = 3;
    (v.places || []).forEach(function (id) {
      var l = locById[id];
      if (l && PLACE_RANK[l.status] && PLACE_RANK[l.status] < base) base = PLACE_RANK[l.status];
    });
    if (v.state === "operational" && base < 2) base = 2;
    return NAMES[base];
  }

  function label(v) {
    return v.nickname ? v.nickname + " " + v.number : v.number;
  }

  function at(vehicles, locId) {
    return vehicles.filter(function (v) {
      return (v.places || []).indexOf(locId) >= 0;
    });
  }

  // Lokomotivy ohlášené na akci (neznámá id se tiše vynechají).
  function forEvent(e, byId) {
    return (e.vehicles || [])
      .map(function (id) {
        return byId[id];
      })
      .filter(Boolean);
  }

  // Hledání podle čísla nebo přezdívky ("477", "papoušek", "Albatros").
  function fold(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[\s.\-]/g, "");
  }
  function search(vehicles, q) {
    var f = fold(q);
    if (!f) return [];
    return vehicles.filter(function (v) {
      return fold(v.number).indexOf(f) >= 0 || fold(v.nickname).indexOf(f) >= 0;
    });
  }

  // Převod starších alb: kdo chytil místo, kde bydlí jediná známá
  // lokomotiva, dostane i její známku (se stejným datem). Razítko místa
  // zůstává. `skip` = klíče lokomotiv, které dítě vrátilo zpět („Omyl“),
  // ty se znovu nepřidávají. Vrací { album, added: [{ key, at }] }.
  function migrate(album, vehicles, locIds, skip) {
    var out = Object.assign({}, album);
    var added = [];
    Object.keys(album).forEach(function (k) {
      if (isVehicleKey(k) || locIds.indexOf(k) < 0) return;
      var here = at(vehicles, k);
      if (here.length !== 1) return;
      var vk = key(here[0]);
      if (out[vk] || (skip || []).indexOf(vk) >= 0) return;
      out[vk] = album[k];
      added.push({ key: vk, at: album[k] });
    });
    return { album: out, added: added };
  }

  // Řada mašinky z čísla: "477.043" → "477", "T 435.0058" → "T 435",
  // "M 131.1302" → "M 131". Mašinky bez řadového čísla ("Adolf",
  // "Krauss 1518", "BN 60 H") řadu nemají (null).
  function series(v) {
    var m = /^((?:[A-Z]{1,2} )?\d{2,3})\.\d/.exec((v && v.number) || "");
    return m ? m[1] : null;
  }

  // Je mašinka první chycená ze své řady? (`caught` je album bez ní.)
  // Vrací řadu, nebo null. Inspirace: „first of class“ v LocoSnap a
  // „první pozorování druhu“ v Seek.
  function newSeries(v, caught, vehicles) {
    var s = series(v);
    if (!s) return null;
    var had = vehicles.some(function (o) {
      return o.id !== v.id && caught[key(o)] && series(o) === s;
    });
    return had ? null : s;
  }

  // Kolik řad má dítě v albu a kolik jich v datech je.
  function seriesCount(caught, vehicles) {
    var all = {};
    var got = {};
    vehicles.forEach(function (v) {
      var s = series(v);
      if (!s) return;
      all[s] = true;
      if (caught[key(v)]) got[s] = true;
    });
    return { got: Object.keys(got).length, total: Object.keys(all).length };
  }

  // Den úlovku v místním čase (YYYY-MM-DD).
  function localDay(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return null;
    var p = function (n) {
      return (n < 10 ? "0" : "") + n;
    };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  // Deník výletů: úlovky seskupené po dnech, nejnovější nahoře. Nic se
  // neukládá, plyne z dat úlovků v albu. Každý den má `day`, `vehicles`
  // (id mašinek v pořadí chycení) a `places` (id míst: orazítkovaná ten
  // den, jinak domov chycené mašinky). Inspirace: deník návštěv v Ekimemo
  // a sbírka zážitků v Placerionu.
  function diary(caught, vehicles, locIds) {
    var byId = {};
    vehicles.forEach(function (v) {
      byId[v.id] = v;
    });
    var days = {};
    function day(d) {
      if (!days[d]) days[d] = { day: d, vehicles: [], places: [], _t: [] };
      return days[d];
    }
    Object.keys(caught).forEach(function (k) {
      var d = localDay(caught[k]);
      if (!d) return;
      if (isVehicleKey(k)) {
        var v = byId[idFromKey(k)];
        if (v) day(d)._t.push({ id: v.id, at: caught[k] });
      } else if (locIds.indexOf(k) >= 0) {
        day(d).places.push(k);
      }
    });
    return Object.keys(days)
      .sort()
      .reverse()
      .map(function (d) {
        var e = days[d];
        e._t.sort(function (a, b) {
          return a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
        });
        e.vehicles = e._t.map(function (x) {
          return x.id;
        });
        e.vehicles.forEach(function (id) {
          var ps = (byId[id].places || []).filter(function (p) {
            return locIds.indexOf(p) >= 0;
          });
          if (!ps.length) return;
          var stamped = ps.filter(function (p) {
            return e.places.indexOf(p) >= 0;
          });
          if (!stamped.length && e.places.indexOf(ps[0]) < 0) e.places.push(ps[0]);
        });
        delete e._t;
        return e;
      });
  }

  var api = {
    PREFIX: PREFIX,
    KINDS: KINDS,
    STATES: STATES,
    RANK: RANK,
    key: key,
    isVehicleKey: isVehicleKey,
    idFromKey: idFromKey,
    rarity: rarity,
    label: label,
    at: at,
    forEvent: forEvent,
    search: search,
    migrate: migrate,
    series: series,
    newSeries: newSeries,
    seriesCount: seriesCount,
    localDay: localDay,
    diary: diary,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LM_VEHICLES = api;
})(this);
