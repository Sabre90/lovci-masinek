// Akce v okolí: které jízdy a akce budou brzy blízko a jak o nich říct
// rodičům („V sobotu: Rožnovský vánoční expres, 20 km od vás“).
// Čistá logika bez DOM. Používá ji appka (js/notify.js) i server, který
// posílá upozornění (tools/send-push.mjs). Testy: node tools/test-nearby.js
(function (root) {
  "use strict";

  // Poloměry, ze kterých si rodič vybírá (km). Pravidla Firestore je hlídají taky.
  var RADII = [25, 50, 100];
  var DEFAULT_RADIUS = 50;
  // Texty česky, jiný jazyk přes js/i18n.js (server: I.withLang podle odběru).
  var I = root.LM_I18N || (typeof require === "function" ? require("./i18n.js") : null);

  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371;
    var toRad = function (d) {
      return (d * Math.PI) / 180;
    };
    var dLat = toRad(lat2 - lat1),
      dLon = toRad(lon2 - lon1);
    var a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Data jako "2026-12-19". Počítá se v UTC, aby nevadil letní čas.
  function parse(iso) {
    var p = iso.split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }
  function addDays(iso, n) {
    var d = parse(iso);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    return Math.round((parse(b) - parse(a)) / 86400000);
  }
  function weekday(iso) {
    return parse(iso).getUTCDay();
  }

  // Kde akce je: vlastní souřadnice akce, jinak místo, ke kterému patří.
  function eventPoint(e, locById) {
    if (typeof e.lat === "number" && typeof e.lon === "number") return { lat: e.lat, lon: e.lon };
    var l = locById[e.locationId];
    if (l && typeof l.lat === "number") return { lat: l.lat, lon: l.lon };
    return null;
  }

  // Akce, které začnou (nebo právě běží) v příštích `days` dnech do `radiusKm`
  // od `pos`. Řazeno podle data, pak podle vzdálenosti.
  // opts: { days: 14, radiusKm: 50, from: 0 } – `from` = od kolikátého dne
  // (0 = dnes, 1 = od zítřka; běžící vícedenní akce se pak nepočítají).
  function soon(events, locById, pos, today, opts) {
    opts = opts || {};
    var days = opts.days == null ? 14 : opts.days;
    var radius = opts.radiusKm || DEFAULT_RADIUS;
    var from = opts.from || 0;
    if (!pos) return [];
    var first = addDays(today, from);
    var last = addDays(today, days);
    var out = [];
    (events || []).forEach(function (e) {
      if (!e || !e.date) return;
      var end = e.endDate || e.date;
      if (end < first || e.date > last) return;
      if (from > 0 && e.date < first) return;
      var pt = eventPoint(e, locById);
      if (!pt) return;
      var km = haversineKm(pos.lat, pos.lon, pt.lat, pt.lon);
      if (km > radius) return;
      out.push({ event: e, loc: locById[e.locationId] || null, km: km, day: e.date < today ? today : e.date });
    });
    out.sort(function (a, b) {
      return a.day < b.day ? -1 : a.day > b.day ? 1 : a.km - b.km;
    });
    return out;
  }

  // „Dnes“, „Zítra“, „V sobotu“ (do týdne), „V sobotu 27. 12.“ (dál).
  function dayPhrase(iso, today) {
    var n = daysBetween(today, iso);
    if (n <= 0) return I.t("Dnes");
    if (n === 1) return I.t("Zítra");
    var w = I.weekdayAt(weekday(iso), true);
    if (n <= 6) return w;
    var d = parse(iso);
    return w + " " + I.dm(d.getUTCDate(), d.getUTCMonth());
  }
  // Dvě řádky do políčka s datem: { top: "Dnes" | "Zítra" | "so", bottom: "20. 12." }
  function dayLabel(iso, today) {
    var n = daysBetween(today, iso);
    var d = parse(iso);
    return {
      top: n <= 0 ? I.t("Dnes") : n === 1 ? I.t("Zítra") : I.weekdayShort(d.getUTCDay()),
      bottom: I.dm(d.getUTCDate(), d.getUTCMonth()),
    };
  }
  function dayShort(iso) {
    var d = parse(iso);
    return I.cap(I.weekdayShort(d.getUTCDay())) + " " + I.dm(d.getUTCDate(), d.getUTCMonth());
  }

  // Vzdálenost zaokrouhlená tak, aby nepředstírala přesnost (poloha
  // domova je uložená jen přibližně).
  function kmRound(km) {
    return km < 10 ? Math.round(km) : Math.round(km / 5) * 5;
  }
  function kmPhrase(km) {
    if (km < 3) return I.t("kousek od vás");
    return I.t("{km} km od vás", { km: kmRound(km) });
  }
  // Bez „od vás“, do políčka v seznamu: „20 km“, „kousek“.
  function kmShort(km) {
    return km < 3 ? I.t("kousek") : kmRound(km) + " km";
  }

  function vehicleNames(e, vehById) {
    return (e.vehicles || [])
      .map(function (id) {
        return vehById && vehById[id];
      })
      .filter(Boolean)
      .map(function (v) {
        return v.nickname ? v.number + " " + v.nickname : v.number;
      });
  }

  function titleOf(item) {
    return I.d("events", item.event, "title") || (item.loc ? item.loc.name : I.t("Akce s mašinkami"));
  }

  // Jedna věta pro seznam v appce: „V sobotu: Rožnovský vánoční expres, 20 km od vás.“
  function sentence(item, today) {
    return dayPhrase(item.day, today) + ": " + titleOf(item) + ", " + kmPhrase(item.km) + ".";
  }

  // Text upozornění. Jedna akce: titulek s dnem a vzdáleností, v textu
  // název a ohlášené mašinky. Víc akcí: přehled po řádcích.
  function pushText(items, today, vehById) {
    if (!items.length) return null;
    if (items.length === 1) {
      var it = items[0];
      var names = vehicleNames(it.event, vehById);
      var body = titleOf(it) + (it.event.place || (it.loc && it.event.title) ? " (" + (it.event.place || it.loc.name) + ")" : "") + ".";
      if (names.length)
        body +=
          " " +
          (names.length > 3
            ? I.t("Pojede {list} a další.", { list: names.slice(0, 3).join(", ") })
            : I.t("Pojede {list}.", { list: names.join(", ") }));
      return {
        title: I.t("{day} jedou mašinky {km}", { day: dayPhrase(it.day, today), km: kmPhrase(it.km) }),
        body: body,
        tag: "akce-" + it.event.id,
      };
    }
    return {
      title: I.tn(items.length, "{n} akce s mašinkami ve vašem okolí", "{n} akce s mašinkami ve vašem okolí", "{n} akcí s mašinkami ve vašem okolí"),
      body: items
        .slice(0, 4)
        .map(function (it) {
          return dayShort(it.day) + ": " + titleOf(it) + " (" + kmShort(it.km) + ")";
        })
        .join("\n") + (items.length > 4 ? "\n" + I.t("…a další v jízdním řádu") : ""),
      tag: "akce-souhrn",
    };
  }

  // Poloha domova se ukládá jen na desetinu stupně (asi 11 × 7 km),
  // jako celá čísla, aby to šlo ohlídat i ve Firestore pravidlech.
  function coarse(pos) {
    return { la: Math.round(pos.lat * 10), lo: Math.round(pos.lon * 10) };
  }
  function fromCoarse(c) {
    return { lat: c.la / 10, lon: c.lo / 10 };
  }

  var api = {
    RADII: RADII,
    DEFAULT_RADIUS: DEFAULT_RADIUS,
    haversineKm: haversineKm,
    addDays: addDays,
    eventPoint: eventPoint,
    soon: soon,
    dayPhrase: dayPhrase,
    dayLabel: dayLabel,
    kmPhrase: kmPhrase,
    kmShort: kmShort,
    sentence: sentence,
    pushText: pushText,
    coarse: coarse,
    fromCoarse: fromCoarse,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LM_NEARBY = api;
})(this);
