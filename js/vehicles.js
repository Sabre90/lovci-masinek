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
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LM_VEHICLES = api;
})(this);
