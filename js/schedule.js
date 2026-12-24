// Kdy se dá mašinka chytit: otevírací doby, provozní dny sezóny a časy akcí.
// Čisté funkce bez DOM, aby šly testovat v Node (tools/test-schedule.js).
//
// Pravidla (viz README, sekce "Kdy se dá chytat"):
// - místo s polem `hours` je k chycení jen v časech podle pravidel,
// - akce z events.json otevírají okno od hodiny před začátkem do hodiny po konci,
// - místa bez `hours` dostanou náhradní (orientační) dobu podle statusu,
// - eventOnly bez `hours` jde chytit jen při akcích.
(function (root) {
  "use strict";

  var EVENT_MARGIN_MIN = 60; // hodina před a po jízdě
  var EVENT_DEFAULT = "09:00-17:00"; // akce bez času
  var EVENT_SINGLE_TIME_LEN_MIN = 180; // "10:05" = odjezd, počítáme 3 h provozu
  var SEARCH_DAYS = 400;

  // Náhradní doba pro místa, která nemají ověřená data.
  var FALLBACK = {
    permanent: [{ time: "09:00-17:00" }],
    byArrangement: [{ time: "09:00-17:00" }],
    seasonal: [{ from: "04-01", to: "10-31", days: [6, 7], holidays: true, time: "09:00-17:00" }],
    eventOnly: [],
  };

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function isoDate(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseISODate(s) {
    var p = s.split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function minutes(hhmm) {
    var p = hhmm.split(":");
    return +p[0] * 60 + +p[1];
  }

  function at(day, mins) {
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, mins);
  }

  // ISO den v týdnu: 1 = pondělí … 7 = neděle
  function isoWeekday(d) {
    return d.getDay() === 0 ? 7 : d.getDay();
  }

  function easterSunday(y) {
    var a = y % 19,
      b = Math.floor(y / 100),
      c = y % 100,
      d = Math.floor(b / 4),
      e = b % 4,
      f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4),
      k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7,
      m = Math.floor((a + 11 * h + 22 * l) / 451),
      month = Math.floor((h + l - 7 * m + 114) / 31),
      day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }

  var FIXED_HOLIDAYS = ["01-01", "05-01", "05-08", "07-05", "07-06", "09-28", "10-28", "11-17", "12-24", "12-25", "12-26"];

  function isHoliday(d) {
    var md = pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    if (FIXED_HOLIDAYS.indexOf(md) >= 0) return true;
    var e = easterSunday(d.getFullYear());
    var t = isoDate(d);
    return t === isoDate(addDays(e, -2)) || t === isoDate(addDays(e, 1));
  }

  function inSeason(d, from, to) {
    var md = pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    from = from || "01-01";
    to = to || "12-31";
    if (from <= to) return md >= from && md <= to;
    return md >= from || md <= to; // sezóna přes Nový rok, např. 11-01 až 03-31
  }

  function ruleAppliesOn(rule, d) {
    if (!inSeason(d, rule.from, rule.to)) return false;
    if (rule.closed && rule.closed.indexOf(isoDate(d).slice(5)) >= 0) return false;
    if (!rule.days) return true;
    if (rule.days.indexOf(isoWeekday(d)) >= 0) return true;
    return !!rule.holidays && isHoliday(d);
  }

  function ownPlaces(loc) {
    return [{ lat: loc.lat, lon: loc.lon, name: loc.name }].concat(loc.stops || []);
  }

  // Akce se koná jinde než obvykle: má vlastní souřadnice dál než 1 km od místa
  // i od všech jeho zastávek (`place` pak říká, kde to je).
  var ELSEWHERE_KM = 1;
  function isElsewhere(loc, e) {
    if (!e || typeof e.lat !== "number") return false;
    if (loc.touring) return true; // putovní akce nemá žádné „obvykle“
    return ownPlaces(loc).every(function (p) {
      var dy = (p.lat - e.lat) * 111.2;
      var dx = (p.lon - e.lon) * 111.2 * Math.cos((e.lat * Math.PI) / 180);
      return Math.sqrt(dx * dx + dy * dy) > ELSEWHERE_KM;
    });
  }

  // Místo „jen na akci“, jehož všechny ohlášené akce jsou jinde (třeba se
  // festival přestěhoval). Na obvyklém místě pak není co chytat.
  function isMoved(loc, events, today) {
    if (loc.status !== "eventOnly" || (loc.hours && loc.hours.length)) return false;
    var own = (events || []).filter(function (e) {
      return e.locationId === loc.id && (e.endDate || e.date) >= today;
    });
    return (
      own.length > 0 &&
      own.every(function (e) {
        return isElsewhere(loc, e);
      })
    );
  }

  function hoursFor(loc) {
    if (loc.hours && loc.hours.length) return { rules: loc.hours, approx: false };
    return { rules: FALLBACK[loc.status] || [], approx: true };
  }

  function eventSpan(e) {
    var t = e.time || EVENT_DEFAULT;
    var parts = t.split("-");
    var s = minutes(parts[0]);
    var end = parts[1] ? minutes(parts[1]) : s + EVENT_SINGLE_TIME_LEN_MIN;
    return [s - EVENT_MARGIN_MIN, end + EVENT_MARGIN_MIN];
  }

  function eventCoversDay(e, d) {
    var t = isoDate(d);
    return t >= e.date && t <= (e.endDate || e.date);
  }

  // Všechna okna jednoho dne: { start, end, kind, places, approx, event }
  function windowsOn(loc, events, day) {
    var out = [];
    var h = hoursFor(loc);
    h.rules.forEach(function (r) {
      if (!ruleAppliesOn(r, day)) return;
      var p = (r.time || "09:00-17:00").split("-");
      out.push({
        start: at(day, minutes(p[0])),
        end: at(day, minutes(p[1])),
        kind: "hours",
        places: ownPlaces(loc),
        approx: h.approx,
      });
    });
    (events || []).forEach(function (e) {
      if (e.locationId !== loc.id || !eventCoversDay(e, day)) return;
      var span = eventSpan(e);
      out.push({
        start: at(day, span[0]),
        end: at(day, span[1]),
        kind: "event",
        places: typeof e.lat === "number" ? [{ lat: e.lat, lon: e.lon, name: e.place || e.title }] : ownPlaces(loc),
        approx: !e.time,
        event: e,
      });
    });
    return out;
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  // Okna, která právě teď běží (může jich být víc, např. muzeum + akce).
  function openNow(loc, events, now) {
    var today = startOfDay(now);
    // akce s okrajem může přesáhnout půlnoc, proto i včerejšek
    return windowsOn(loc, events, addDays(today, -1))
      .concat(windowsOn(loc, events, today))
      .filter(function (w) {
        return w.start <= now && now < w.end;
      });
  }

  // Nejbližší okno, které teprve začne.
  function nextWindow(loc, events, now) {
    var today = startOfDay(now);
    for (var i = 0; i < SEARCH_DAYS; i++) {
      var ws = windowsOn(loc, events, addDays(today, i))
        .filter(function (w) {
          return w.start > now;
        })
        .sort(function (a, b) {
          return a.start - b.start;
        });
      if (ws.length) return ws[0];
    }
    return null;
  }

  // Místo „jen na akci“, kde teď nic neběží a žádná další akce není ohlášená.
  // Appka tam dítě neposílá a nabídne mu něco jiného.
  function isDormant(loc, events, now) {
    if (loc.status !== "eventOnly" || (loc.hours && loc.hours.length)) return false;
    var own = (events || []).filter(function (e) {
      return e.locationId === loc.id;
    });
    if (!own.length) return true;
    return !openNow(loc, own, now).length && !nextWindow(loc, own, now);
  }

  // Všechna místa, kde se mašinka kdy dá chytit (pro výpočet vzdálenosti).
  function allPlaces(loc, events, today) {
    // Putovní akce (`touring`, např. Den železnice) stálé místo nemá.
    var places = loc.touring || isMoved(loc, events, today) ? [] : ownPlaces(loc);
    (events || []).forEach(function (e) {
      if (e.locationId === loc.id && (e.endDate || e.date) >= today && typeof e.lat === "number") {
        places.push({ lat: e.lat, lon: e.lon, name: e.place || e.title });
      }
    });
    return places;
  }

  // --- Texty pro děti (česky, jiný jazyk přes js/i18n.js) ---

  var I = root.LM_I18N || (typeof require === "function" ? require("./i18n.js") : null);

  function hhmm(d) {
    return d.getHours() + ":" + pad(d.getMinutes());
  }

  function dayMonth(d, now) {
    var s = I.dm(d.getDate(), d.getMonth());
    return d.getFullYear() !== now.getFullYear() ? s + " " + d.getFullYear() : s;
  }

  // "dnes v 10:00", "zítra v 9:30", "v sobotu v 10:00", "v sobotu 14. 6. v 10:00"
  // (anglicky "today at 10:00", "on Saturday 14 Jun at 10:00")
  function whenText(d, now) {
    var days = Math.round((startOfDay(d) - startOfDay(now)) / 86400000);
    var v = { time: hhmm(d) };
    if (days === 0) return I.t("dnes v {time}", v);
    if (days === 1) return I.t("zítra v {time}", v);
    v.day = I.weekdayAt(d.getDay());
    if (days < 7) return I.t("{day} v {time}", v);
    v.date = dayMonth(d, now);
    return I.t("{day} {date} v {time}", v);
  }

  // Krátce do řádku seznamu: "dnes 10:00", "zítra 9:30", "so 10:00", "so 14. 6."
  // noTime: u orientačních časů ukážeme jen den.
  function whenShort(d, now, noTime) {
    var days = Math.round((startOfDay(d) - startOfDay(now)) / 86400000);
    var t = noTime ? "" : " " + hhmm(d);
    if (days === 0) return I.t("dnes") + t;
    if (days === 1) return I.t("zítra") + t;
    if (days < 7) return I.weekdayShort(d.getDay()) + t;
    return I.weekdayShort(d.getDay()) + " " + I.dm(d.getDate(), d.getMonth());
  }

  // Kalendář se kontroluje každý čtvrtek (týdenní úloha, viz README).
  // checked = den poslední kontroly z data/updated.json. next = nejbližší
  // čtvrtek po ní; když už minul (kontrola se zpozdila), radši nic neslibujeme.
  var UPDATE_WEEKDAY = 4;
  function updateInfo(checked, now) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(checked || "")) return null;
    var last = parseISODate(checked);
    var next = parseISODate(checked);
    next.setDate(next.getDate() + ((UPDATE_WEEKDAY - next.getDay() + 7) % 7 || 7));
    return { last: last, next: isoDate(next) >= isoDate(now) ? next : null };
  }

  var api = {
    updateInfo: updateInfo,
    FALLBACK: FALLBACK,
    EVENT_MARGIN_MIN: EVENT_MARGIN_MIN,
    windowsOn: windowsOn,
    openNow: openNow,
    nextWindow: nextWindow,
    isDormant: isDormant,
    isElsewhere: isElsewhere,
    isMoved: isMoved,
    allPlaces: allPlaces,
    hoursFor: hoursFor,
    isHoliday: isHoliday,
    isoDate: isoDate,
    parseISODate: parseISODate,
    whenText: whenText,
    whenShort: whenShort,
    hhmm: hhmm,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LM_SCHEDULE = api;
})(this);
