(function () {
  "use strict";

  var STORAGE_KEY = "vindobona_v1";
  var CATCH_RADIUS_KM = 0.3; // must be within ~300m of a location to catch it

  var STATUS_LABEL = {
    permanent: "K vidění denně",
    byArrangement: "Návštěva po domluvě",
    seasonal: "Jezdí sezónně",
    eventOnly: "Pouze při akcích — sledujte kalendář",
  };

  var LOCATIONS = [];
  var EVENTS = [];
  var caught = {}; // id -> iso date string
  var userPos = null;
  var activeId = null;
  // idle | requesting | granted | denied | unavailable | override
  var locationState = "idle";

  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) caught = JSON.parse(raw) || {};
    } catch (e) {
      caught = caught || {};
    }
  }
  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(caught));
    } catch (e) {}
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371,
      toRad = function (d) {
        return (d * Math.PI) / 180;
      };
    var dLat = toRad(lat2 - lat1),
      dLon = toRad(lon2 - lon1);
    var a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  var MONTHS_CZ = ["led", "úno", "bře", "dub", "kvě", "čvn", "čvc", "srp", "zář", "říj", "lis", "pro"];

  function locationById(id) {
    return LOCATIONS.filter(function (l) {
      return l.id === id;
    })[0];
  }

  function todayISO() {
    var d = now();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function upcomingEvents() {
    var today = todayISO();
    return EVENTS.filter(function (e) {
      return (e.endDate || e.date) >= today;
    }).sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    });
  }

  function upcomingEventsFor(locId) {
    return upcomingEvents().filter(function (e) {
      return e.locationId === locId;
    });
  }

  // ---------- Presentation helpers ----------

  var RARITY_STARS = { common: 1, rare: 2, legendary: 3 };
  var RARITY_NAME = { common: "Běžná", rare: "Vzácná", legendary: "Legendární" };
  var SHORT_STATUS = {
    permanent: "Každý den",
    byArrangement: "Po domluvě",
    seasonal: "V sezóně",
    eventOnly: "Jen při akcích",
  };
  var WEEKDAYS_CZ = ["ne", "po", "út", "st", "čt", "pá", "so"];
  var MONTHS_FULL = ["leden", "únor", "březen", "duben", "květen", "červen", "červenec", "srpen", "září", "říjen", "listopad", "prosinec"];

  var LEVELS = [
    [0, "Začínající lovec"],
    [3, "Mladý výpravčí"],
    [10, "Pomocník strojvůdce"],
    [20, "Strojvůdce"],
    [40, "Mistr mašinek"],
    [70, "Legenda kolejí"],
  ];

  // Picture "kind" derived from the free-text traction field.
  function kindOf(loc) {
    var w = ((loc.wheel || "") + " " + (loc.code || "")).toLowerCase();
    if (/parn/.test(w)) return "steam";
    if (/elektr/.test(w)) return "electric";
    if (/motor|diesel|t\d{3}|m \d{3}/.test(w)) return "diesel";
    return "museum";
  }

  // Hand-drawn style flat illustrations: ink outline + one body colour
  // (.b uses the kind colour, .p is paper, everything else is ink).
  var ART = {
    steam:
      '<svg viewBox="0 0 96 64" class="loco"><g stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">' +
      '<path class="i" d="M17 9h8l-1 4h-6z"/><rect class="b" x="17" y="13" width="8" height="12"/>' +
      '<rect class="b" x="31" y="17" width="9" height="8" rx="4"/>' +
      '<rect class="b" x="12" y="24" width="48" height="19" rx="4"/>' +
      '<path class="b" d="M58 14h25v29H58z"/><path class="i" d="M55 10h31v5H55z"/>' +
      '<rect class="p" x="63" y="19" width="12" height="10" rx="1.5"/>' +
      '<path class="i" d="M4 43h86v6H4z"/><path class="b" d="M12 43 4 52h10z"/>' +
      '<circle class="p" cx="26" cy="52" r="8"/><circle class="p" cx="44" cy="52" r="8"/><circle class="p" cx="76" cy="53" r="6"/>' +
      '<path class="n" d="M26 52h18"/><circle class="i" cx="26" cy="52" r="2"/><circle class="i" cx="44" cy="52" r="2"/>' +
      "</g></svg>",
    diesel:
      '<svg viewBox="0 0 96 64" class="loco"><g stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">' +
      '<path class="b" d="M8 44V26c0-6 5-11 12-11h62c4 0 6 2 6 6v23z"/>' +
      '<path class="p" d="M8 34h80v5H8z"/>' +
      '<rect class="p" x="14" y="20" width="10" height="9" rx="2"/><rect class="p" x="29" y="20" width="10" height="9" rx="1.5"/>' +
      '<rect class="p" x="44" y="20" width="10" height="9" rx="1.5"/><rect class="p" x="59" y="20" width="10" height="9" rx="1.5"/>' +
      '<rect class="p" x="74" y="20" width="9" height="9" rx="1.5"/>' +
      '<path class="i" d="M6 44h84v5H6z"/>' +
      '<circle class="p" cx="22" cy="53" r="5"/><circle class="p" cx="34" cy="53" r="5"/><circle class="p" cx="64" cy="53" r="5"/><circle class="p" cx="76" cy="53" r="5"/>' +
      "</g></svg>",
    electric:
      '<svg viewBox="0 0 96 64" class="loco"><g stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">' +
      '<path class="n" d="M30 5h36M48 5 38 14l10 6 10-6z"/>' +
      '<path class="b" d="M10 44V24c0-3 2-4 5-4h66c3 0 5 1 5 4v20z"/>' +
      '<rect class="p" x="15" y="25" width="11" height="9" rx="1.5"/><rect class="p" x="70" y="25" width="11" height="9" rx="1.5"/>' +
      '<path class="n" d="M34 26v12M42 26v12M50 26v12M58 26v12"/>' +
      '<path class="i" d="M6 44h84v5H6z"/>' +
      '<circle class="p" cx="20" cy="53" r="5"/><circle class="p" cx="32" cy="53" r="5"/><circle class="p" cx="64" cy="53" r="5"/><circle class="p" cx="76" cy="53" r="5"/>' +
      "</g></svg>",
    museum:
      '<svg viewBox="0 0 96 64" class="loco"><g stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">' +
      '<path class="b" d="M8 58V26L48 8l40 18v32z"/>' +
      '<path class="p" d="M30 58V38a18 18 0 0 1 36 0v20z"/>' +
      '<path class="n" d="M38 58V44M48 58V40M58 58V44"/>' +
      '<rect class="p" x="14" y="32" width="9" height="9" rx="1.5"/><rect class="p" x="73" y="32" width="9" height="9" rx="1.5"/>' +
      '<path class="n" d="M4 58h88"/>' +
      "</g></svg>",
  };

  function artHTML(loc, cls) {
    var k = kindOf(loc);
    return '<div class="art kind-' + k + (cls ? " " + cls : "") + '" aria-hidden="true">' + ART[k] + "</div>";
  }

  function starsHTML(rarity) {
    var n = RARITY_STARS[rarity] || 1;
    var s = "";
    for (var i = 0; i < 3; i++) {
      s +=
        '<svg viewBox="0 0 20 20" class="star' +
        (i < n ? "" : " off") +
        '"><path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/></svg>';
    }
    return '<span class="stars" role="img" aria-label="' + (RARITY_NAME[rarity] || "") + '">' + s + "</span>";
  }

  function kmText(km) {
    if (km < 1) return Math.round(km * 1000) + " m";
    return (km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)) + " km";
  }

  function shortDate(iso) {
    var d = new Date(iso + "T00:00:00");
    return WEEKDAYS_CZ[d.getDay()] + " " + d.getDate() + ". " + (d.getMonth() + 1) + ".";
  }

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  // Custom role="button" elements need Enter/Space activation by hand.
  function bindActivate(node, handler) {
    node.setAttribute("role", "button");
    node.setAttribute("tabindex", "0");
    node.addEventListener("click", handler);
    node.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        handler(ev);
      }
    });
  }

  // ---------- Geo ----------

  // Kde a kdy se dá chytit, řeší js/schedule.js (otevírací doby, sezóny,
  // akce ±1 h). Tady jen spojujeme čas s polohou.
  var S = window.LM_SCHEDULE;

  // Pro testování: ?now=2027-05-01T10:00 nastaví pevný čas.
  var nowOverride = (function () {
    try {
      var v = new URLSearchParams(window.location.search).get("now");
      var d = v ? new Date(v) : null;
      return d && !isNaN(d) ? d : null;
    } catch (e) {
      return null;
    }
  })();
  function now() {
    return nowOverride ? new Date(nowOverride.getTime()) : new Date();
  }

  function nearestPlace(places) {
    if (!userPos) return places[0];
    return places.reduce(function (best, c) {
      var dBest = haversineKm(userPos.lat, userPos.lon, best.lat, best.lon);
      var dC = haversineKm(userPos.lat, userPos.lon, c.lat, c.lon);
      return dC < dBest ? c : best;
    });
  }

  function distanceKm(loc) {
    if (!userPos) return null;
    var t = nearestPlace(S.allPlaces(loc, EVENTS, todayISO()));
    return haversineKm(userPos.lat, userPos.lon, t.lat, t.lon);
  }

  function nearAny(places) {
    if (!userPos) return false;
    return places.some(function (p) {
      return haversineKm(userPos.lat, userPos.lon, p.lat, p.lon) <= CATCH_RADIUS_KM;
    });
  }

  // { ready, near, open (okno teď), next (příští okno) }
  function catchState(loc) {
    var t = now();
    var open = S.openNow(loc, EVENTS, t);
    var readyWin = open.filter(function (w) {
      return nearAny(w.places);
    })[0];
    var near = nearAny(S.allPlaces(loc, EVENTS, todayISO()));
    return {
      ready: !!readyWin,
      near: near,
      open: readyWin || open[0] || null,
      next: readyWin ? null : S.nextWindow(loc, EVENTS, t),
    };
  }

  function canCatch(loc) {
    return catchState(loc).ready;
  }

  // Muzeum je "zavřené", vlak "nejede".
  function isRide(loc, w) {
    return (w && w.kind === "event") || !!(loc.stops && loc.stops.length) || loc.status === "eventOnly";
  }

  // Krátký text do seznamu a na lístek.
  function whenLabel(loc, st) {
    if (st.open) return st.open.kind === "event" || isRide(loc) ? "Teď jede" : "Teď otevřeno";
    if (st.next) return (isRide(loc, st.next) ? "Jede " : "Otevřeno ") + S.whenShort(st.next.start, now(), st.next.approx);
    return "Termín zatím neznáme";
  }

  function closedText(loc, st) {
    var head = isRide(loc, st.next) ? "Teď tu nic nejede" : "Teď je tu zavřeno";
    if (!st.next) return head + ". Další jízdu zatím neznáme, sleduj jízdní řád.";
    return head + ", přijď " + S.whenText(st.next.start, now()) + ".";
  }

  // ---------- Header ----------

  function renderProgress() {
    var n = Object.keys(caught).length;
    document.getElementById("progressCount").textContent = n;
    document.getElementById("progressTotal").textContent = LOCATIONS.length;
    document.getElementById("progressRing").setAttribute("aria-label", "Moje album: " + n + " z " + LOCATIONS.length);
    var level = LEVELS[0][1];
    LEVELS.forEach(function (l) {
      if (n >= l[0]) level = l[1];
    });
    document.getElementById("levelName").textContent = level;
    var about = document.getElementById("locationCountAbout");
    if (about) about.textContent = LOCATIONS.length;
  }

  // ---------- Explore ----------

  var exploreFilter = "all";
  var FILTER_OPTIONS = [
    { key: "all", label: "Vše" },
    { key: "reach", label: "Tady a teď" },
    { key: "permanent", label: "Každý den" },
    { key: "seasonal", label: "V sezóně" },
    { key: "eventOnly", label: "Při akcích" },
    { key: "byArrangement", label: "Po domluvě" },
    { key: "legendary", label: "Legendární" },
  ];

  function matchesFilter(loc) {
    if (exploreFilter === "all") return true;
    if (exploreFilter === "reach") return canCatch(loc);
    if (exploreFilter === "legendary") return loc.rarity === "legendary";
    return loc.status === exploreFilter;
  }

  function renderExploreFilters() {
    var wrap = document.getElementById("exploreFilters");
    wrap.innerHTML = "";
    FILTER_OPTIONS.forEach(function (opt) {
      var b = el("button", "chip", opt.label);
      b.type = "button";
      b.setAttribute("aria-pressed", exploreFilter === opt.key ? "true" : "false");
      b.addEventListener("click", function () {
        exploreFilter = opt.key;
        renderExploreFilters();
        renderExplore();
      });
      wrap.appendChild(b);
    });
  }

  function renderLocationBanner() {
    var box = document.getElementById("locationBanner");
    var msg = null;
    if (locationState === "idle" || locationState === "requesting") msg = "Hledám, kde právě jsi…";
    else if (locationState === "denied") msg = "Bez polohy nevím, co je blízko. Povol ji v nastavení prohlížeče.";
    else if (locationState === "unavailable") msg = "Polohu teď nejde zjistit. Zkus to venku nebo za chvíli.";
    box.innerHTML = msg ? '<p class="notice">' + msg + "</p>" : "";
  }

  function sortedUncaught() {
    var items = LOCATIONS.filter(function (l) {
      return !caught[l.id];
    });
    items.sort(function (a, b) {
      var da = distanceKm(a),
        db = distanceKm(b);
      if (da == null && db == null) return 0;
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db;
    });
    return items;
  }

  function renderHero(loc) {
    var area = document.getElementById("heroArea");
    if (!loc) {
      area.innerHTML = "";
      return;
    }
    var km = distanceKm(loc);
    var st = catchState(loc);
    var ready = st.ready;
    var when = st.near && !ready ? (isRide(loc, st.next) ? "Teď nejede" : "Teď zavřeno") : whenLabel(loc, st);
    var note = st.near && !ready ? '<p class="ticket-note">' + closedText(loc, st) + "</p>" : "";
    var card = el(
      "div",
      "ticket kind-" + kindOf(loc),
      '<div class="ticket-top">' +
        '<span class="ticket-label">' +
        (ready ? "Je přímo tady!" : st.near ? "Jsi u ní" : "Nejbližší mašinka") +
        "</span>" +
        starsHTML(loc.rarity) +
        "</div>" +
        '<div class="ticket-art">' +
        ART[kindOf(loc)] +
        "</div>" +
        '<div class="ticket-perf" aria-hidden="true"></div>' +
        '<div class="ticket-body">' +
        "<h3>" +
        loc.name +
        "</h3>" +
        '<div class="ticket-row"><span class="ticket-km">' +
        (km != null ? kmText(km) : "—") +
        '</span><span class="ticket-when">' +
        when +
        "</span></div>" +
        note +
        (ready ? '<button type="button" class="btn-catch" id="heroCatch">Chytit!</button>' : "") +
        "</div>"
    );
    bindActivate(card, function (ev) {
      if (ev.target && ev.target.id === "heroCatch") return;
      openSheet(loc.id);
    });
    area.innerHTML = "";
    area.appendChild(card);
    var hc = document.getElementById("heroCatch");
    if (hc)
      hc.addEventListener("click", function (ev) {
        ev.stopPropagation();
        openSheet(loc.id); // v detailu si dítě vybere: s fotkou, nebo bez
      });
  }

  function rowHTML(loc) {
    var km = distanceKm(loc);
    var st = catchState(loc);
    var sub = st.ready ? '<b class="here">Jsi tady, chyť ji!</b>' : st.near ? closedText(loc, st) : whenLabel(loc, st);
    return (
      artHTML(loc) +
      '<div class="row-main"><div class="row-name">' +
      loc.name +
      '</div><div class="row-sub">' +
      sub +
      "</div></div>" +
      '<div class="row-side"><div class="dist">' +
      (km != null ? kmText(km) : "") +
      "</div>" +
      starsHTML(loc.rarity) +
      "</div>"
    );
  }

  function renderExplore() {
    renderLocationBanner();
    var all = sortedUncaught();
    var list = document.getElementById("exploreList");
    var title = document.getElementById("exploreTitle");
    list.innerHTML = "";
    if (all.length === 0) {
      renderHero(null);
      title.textContent = "";
      list.innerHTML = '<p class="empty">Máš je všechny. Jsi opravdová legenda kolejí!</p>';
      return;
    }
    var hero = exploreFilter === "all" ? all[0] : null;
    renderHero(hero);
    var items = all.filter(matchesFilter).filter(function (l) {
      return l !== hero;
    });
    title.textContent = hero ? "Další mašinky" : "Nalezeno: " + items.length;
    if (items.length === 0) {
      list.innerHTML =
        exploreFilter === "reach"
          ? '<p class="empty">Tady teď žádná mašinka není. Vyber si výlet ze seznamu.</p>'
          : '<p class="empty">Nic takového tu zatím nemáme.</p>';
      return;
    }
    items.forEach(function (loc) {
      var row = el("div", "row", rowHTML(loc));
      bindActivate(row, function () {
        openSheet(loc.id);
      });
      list.appendChild(row);
    });
  }

  // ---------- Album ----------

  function renderCollection() {
    var area = document.getElementById("collectionArea");
    area.innerHTML = "";
    var counts = { common: [0, 0], rare: [0, 0], legendary: [0, 0] };
    LOCATIONS.forEach(function (l) {
      var c = counts[l.rarity] || counts.common;
      c[1]++;
      if (caught[l.id]) c[0]++;
    });
    area.appendChild(
      el(
        "div",
        "tally",
        ["common", "rare", "legendary"]
          .map(function (r) {
            return (
              '<div class="tally-item">' +
              starsHTML(r) +
              '<div class="tally-n">' +
              counts[r][0] +
              "<small>/" +
              counts[r][1] +
              '</small></div><div class="tally-l">' +
              RARITY_NAME[r] +
              "</div></div>"
            );
          })
          .join("")
      )
    );
    if (!Object.keys(caught).length) {
      area.appendChild(el("p", "empty", "Album je zatím prázdné. První známka čeká na tvůj výlet!"));
    }
    var grid = el("div", "album");
    // Fixed order (by number) like a real stamp album: caught stamps fill
    // their own slot, so kids see the gaps they still need.
    LOCATIONS.forEach(function (loc, i) {
      var isCaught = !!caught[loc.id];
      var card;
      if (isCaught) {
        card = el(
          "div",
          "stamp r-" + loc.rarity,
          '<div class="stamp-inner">' +
            '<div class="stamp-pic" data-photo="' +
            loc.id +
            '">' +
            artHTML(loc) +
            "</div>" +
            '<div class="stamp-name">' +
            loc.name +
            "</div>" +
            starsHTML(loc.rarity) +
            "</div>"
        );
        bindActivate(card, function () {
          openSheet(loc.id);
        });
      } else {
        card = el("div", "slot", '<span class="slot-no">' + (i + 1) + "</span>" + '<div class="slot-art">' + ART[kindOf(loc)] + "</div>");
        card.setAttribute("aria-label", "Prázdné místo číslo " + (i + 1));
      }
      grid.appendChild(card);
    });
    area.appendChild(grid);
    grid.querySelectorAll("[data-photo]").forEach(function (box) {
      showPhotoIn(box, box.getAttribute("data-photo"));
    });
  }

  // Když k úlovku existuje fotka, nahradí kreslenou mašinku.
  function showPhotoIn(box, id) {
    if (!box || !window.LM_PHOTOS) return;
    window.LM_PHOTOS.url(id).then(function (u) {
      if (!u || !box.isConnected) return;
      box.innerHTML = '<img class="catch-photo" alt="Moje fotka mašinky" src="' + u + '">';
      box.classList.add("has-photo");
    });
  }

  // ---------- Sources ----------

  function sourceHref(str) {
    if (!str) return null;
    var token = str.split(/\s+—\s+|;/)[0].trim();
    if (!token) return null;
    if (!/^https?:\/\//i.test(token)) token = "https://" + token;
    return token;
  }

  function sourceLinkHTML(e) {
    var href = sourceHref(e.source);
    if (!href) return "";
    return '<a class="src" href="' + href + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">zdroj</a>';
  }

  // ---------- Calendar (timetable style) ----------

  function timetableRowHTML(e, title, place) {
    var d = new Date(e.date + "T00:00:00");
    return (
      '<div class="tt-date"><span class="tt-d">' +
      d.getDate() +
      ".</span><span class=\"tt-w\">" +
      WEEKDAYS_CZ[d.getDay()] +
      "</span></div>" +
      '<div class="tt-main"><div class="tt-title">' +
      title +
      '</div><div class="tt-place">' +
      place +
      "</div></div>"
    );
  }

  function renderCalendar() {
    var area = document.getElementById("calendarArea");
    var events = upcomingEvents();
    area.innerHTML = "";
    if (!events.length) {
      area.innerHTML =
        '<p class="empty">Teď nemáme potvrzené žádné jízdy. Muzea ale fungují celý rok, podívej se do záložky Lovit.</p>';
      return;
    }
    var lastMonth = null,
      board = null;
    events.forEach(function (e) {
      var d = new Date(e.date + "T00:00:00");
      var mk = d.getFullYear() * 12 + d.getMonth();
      if (mk !== lastMonth) {
        board = el("div", "timetable");
        board.appendChild(el("div", "tt-head", MONTHS_FULL[d.getMonth()] + " " + d.getFullYear()));
        area.appendChild(board);
        lastMonth = mk;
      }
      var loc = locationById(e.locationId);
      var place = (loc ? loc.name : "") + (sourceLinkHTML(e) ? " · " + sourceLinkHTML(e) : "");
      var row = el("div", "tt-row", timetableRowHTML(e, e.title || (loc ? loc.name : ""), place));
      if (loc)
        bindActivate(row, function () {
          openSheet(loc.id);
        });
      board.appendChild(row);
    });
  }

  // ---------- Detail sheet ----------

  function catchBlockHTML(loc) {
    if (caught[loc.id]) {
      return (
        '<div class="caught-stamp">Uloveno ' +
        new Date(caught[loc.id]).toLocaleDateString("cs-CZ") +
        "</div>" +
        '<button type="button" class="btn-link" id="uncatchBtn">Omyl? Vrátit zpět</button>'
      );
    }
    var st = catchState(loc);
    var approx = st.open && st.open.approx ? '<p class="catch-help">Čas je jen orientační, před výletem ho ověř u provozovatele.</p>' : "";
    if (st.ready) {
      return (
        '<button class="btn-catch big" id="catchBtn">Vyfotit a chytit!</button>' +
        '<button type="button" class="btn-plain" id="catchNoPhotoBtn">Chytit bez fotky</button>' +
        '<p class="catch-help">S fotkou bude známka v albu tvoje vlastní. Bez fotky dostaneš kreslenou.</p>'
      );
    }
    var km = distanceKm(loc);
    var label, help;
    if (st.near) {
      label = isRide(loc, st.next) ? "Teď tu nic nejede" : "Teď je zavřeno";
      help = st.next ? "Přijď " + S.whenText(st.next.start, now()) + "." : "Další termín zatím neznáme, sleduj jízdní řád.";
      if (st.next && st.next.approx) help += " Čas je jen orientační, ověř ho u provozovatele.";
    } else if (km != null) {
      label = "Ještě " + kmText(km);
      help = "Až budeš do " + Math.round(CATCH_RADIUS_KM * 1000) + " m, půjde mašinku chytit";
      help += st.open ? " (" + (isRide(loc, st.open) ? "jede" : "otevřeno") + " do " + S.hhmm(st.open.end) + ")." : st.next ? ", nejbližší termín " + S.whenText(st.next.start, now()) + "." : ". Termín zatím neznáme.";
      if (approx) help += " Časy jsou orientační.";
    } else if (locationState === "denied") {
      label = "Povol polohu";
      help = "Bez polohy nepoznáme, že jsi na místě.";
    } else if (locationState === "unavailable") {
      label = "Poloha nedostupná";
      help = "Zkus to za chvíli znovu.";
    } else {
      label = "Hledám polohu…";
      help = "Chvilku strpení.";
    }
    return '<button class="btn-catch big" disabled>' + label + '</button><p class="catch-help">' + help + "</p>";
  }

  function sheetEventsHTML(loc) {
    var events = upcomingEventsFor(loc.id);
    if (!events.length) return "";
    return (
      '<h3 class="sheet-h">Kdy jede</h3><div class="timetable">' +
      events
        .map(function (e) {
          var place = sourceLinkHTML(e);
          if (e.time) place = e.time.replace("-", "–") + (place ? " · " + place : "");
          if (typeof e.lat === "number" && userPos) {
            place = kmText(haversineKm(userPos.lat, userPos.lon, e.lat, e.lon)) + " odsud" + (place ? " · " + place : "");
          }
          return '<div class="tt-row static">' + timetableRowHTML(e, e.title || loc.name, place) + "</div>";
        })
        .join("") +
      "</div>"
    );
  }

  function sheetInnerHTML(loc) {
    var k = kindOf(loc);
    var rows = [
      ["Lokomotiva", loc.code],
      ["Typ", loc.wheel],
      ["Postavena", loc.built],
      ["Provozovatel", loc.operator],
      ["Dostupnost", STATUS_LABEL[loc.status]],
    ];
    if (loc.stops && loc.stops.length) {
      rows.push([
        "Zastávky",
        loc.stops
          .map(function (s) {
            return s.name;
          })
          .join(", "),
      ]);
    }
    var km = distanceKm(loc);
    return (
      '<div class="sheet-art kind-' +
      k +
      '" id="sheetArt">' +
      ART[k] +
      "</div>" +
      '<div class="sheet-body">' +
      '<div class="sheet-meta">' +
      starsHTML(loc.rarity) +
      "<span>" +
      RARITY_NAME[loc.rarity] +
      "</span></div>" +
      '<h2 id="sheetTitle">' +
      loc.name +
      "</h2>" +
      '<p class="desc">' +
      loc.desc +
      "</p>" +
      '<dl class="facts"><div><dt>Kdy</dt><dd>' +
      whenLabel(loc, catchState(loc)) +
      "</dd></div>" +
      (km != null ? "<div><dt>Daleko</dt><dd>" + kmText(km) + "</dd></div>" : "") +
      (loc.built && /\d/.test(loc.built) ? "<div><dt>Rok</dt><dd>" + loc.built + "</dd></div>" : "") +
      "</dl>" +
      (loc.stops && loc.stops.length ? '<p class="stops-note">Chytit ji můžeš na kterékoli zastávce trasy.</p>' : "") +
      catchBlockHTML(loc) +
      sheetEventsHTML(loc) +
      '<details class="nerd"><summary>Pro fajnšmekry</summary><dl>' +
      rows
        .filter(function (r) {
          return r[1] && r[1] !== "—";
        })
        .map(function (r) {
          return "<dt>" + r[0] + "</dt><dd>" + r[1] + "</dd>";
        })
        .join("") +
      (loc.source ? "<dt>Zdroj</dt><dd>" + sourceLinkHTML(loc) + "</dd>" : "") +
      "</dl></details></div>"
    );
  }

  function activeLocation() {
    return locationById(activeId);
  }

  function renderSheet() {
    var loc = activeLocation();
    if (!loc) return;
    var content = document.getElementById("sheetContent");
    var openNerd = content.querySelector("details.nerd[open]");
    content.innerHTML = sheetInnerHTML(loc);
    if (openNerd) content.querySelector("details.nerd").open = true;
    if (caught[loc.id]) showPhotoIn(document.getElementById("sheetArt"), loc.id);
    var btn = document.getElementById("catchBtn");
    if (btn)
      btn.addEventListener("click", function () {
        doCatch(loc);
      });
    var npbtn = document.getElementById("catchNoPhotoBtn");
    if (npbtn)
      npbtn.addEventListener("click", function () {
        if (canCatch(loc)) finishCatch(loc);
      });
    var unbtn = document.getElementById("uncatchBtn");
    if (unbtn)
      unbtn.addEventListener("click", function () {
        doUncatch(loc);
      });
  }

  var lastFocus = null;
  function openSheet(id) {
    lastFocus = document.activeElement;
    activeId = id;
    document.getElementById("sheetContent").innerHTML = "";
    renderSheet();
    document.getElementById("sheet").scrollTop = 0;
    document.getElementById("scrim").classList.add("show");
    document.getElementById("sheet").classList.add("show");
    document.getElementById("sheetClose").focus();
  }
  function closeSheet() {
    document.getElementById("scrim").classList.remove("show");
    document.getElementById("sheet").classList.remove("show");
    activeId = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function showToast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    window.clearTimeout(showToast._h);
    showToast._h = window.setTimeout(function () {
      t.classList.remove("show");
    }, 2400);
  }

  function playCatchFx(loc) {
    var fx = document.getElementById("stampFx");
    document.getElementById("stampDate").textContent = new Date().toLocaleDateString("cs-CZ");
    fx.classList.remove("play");
    void fx.offsetWidth;
    fx.classList.add("play");
    if (navigator.vibrate) navigator.vibrate([30, 40, 90]);
  }

  // Lets js/cloud.js (optional account sync) follow and replace the album
  // without app.js knowing anything about Firebase.
  function emitAlbum(type, detail) {
    try {
      document.dispatchEvent(new CustomEvent("lovci:" + type, { detail: detail }));
    } catch (e) {}
  }

  function rerenderAll() {
    renderProgress();
    renderExplore();
    renderCollection();
    if (activeId) renderSheet();
  }

  // Chytit = vyfotit. Foťák otevřeme hned v kliknutí (jinak ho prohlížeč
  // zablokuje), chycení se zapíše až s fotkou. Fotka se nevyhodnocuje.
  function doCatch(loc) {
    if (!canCatch(loc)) return;
    var input = document.getElementById("photoInput");
    input.value = "";
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var save = window.LM_PHOTOS
        ? window.LM_PHOTOS.compress(file).then(function (b) {
            return window.LM_PHOTOS.put(loc.id, b);
          })
        : Promise.reject();
      save
        .catch(function () {
          showToast("Fotku se nepodařilo uložit, známka je ale tvoje.");
        })
        .then(function () {
          finishCatch(loc);
        });
    };
    input.click();
  }

  function finishCatch(loc) {
    caught[loc.id] = new Date().toISOString();
    saveState();
    emitAlbum("catch", { id: loc.id, at: caught[loc.id] });
    playCatchFx(loc);
    renderProgress();
    closeSheet();
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      showToast("Nová známka v albu: " + loc.name);
    }, 400);
  }

  function doUncatch(loc) {
    delete caught[loc.id];
    if (window.LM_PHOTOS) window.LM_PHOTOS.remove(loc.id).catch(function () {});
    saveState();
    emitAlbum("uncatch", { id: loc.id });
    renderProgress();
    closeSheet();
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      showToast("Vráceno zpět: " + loc.name);
    }, 200);
  }

  function selectTab(tab) {
    document.querySelectorAll(".panel").forEach(function (p) {
      p.classList.remove("active");
    });
    document.getElementById("panel-" + tab).classList.add("active");
    document.querySelectorAll("nav.tabbar button").forEach(function (b) {
      b.setAttribute("aria-selected", b.getAttribute("data-tab") === tab ? "true" : "false");
    });
    if (tab === "collection") renderCollection();
    if (tab === "calendar") renderCalendar();
    window.scrollTo(0, 0);
  }

  function onPositionUpdate() {
    renderExplore();
    if (activeId) renderSheet();
  }

  // For local testing without physically visiting a site: ?lat=..&lon=..
  // overrides the device's real geolocation with a fixed test position.
  function locationOverrideFromQuery() {
    try {
      var params = new URLSearchParams(window.location.search);
      var lat = parseFloat(params.get("lat"));
      var lon = parseFloat(params.get("lon"));
      if (isFinite(lat) && isFinite(lon)) return { lat: lat, lon: lon };
    } catch (e) {}
    return null;
  }

  function requestLocation() {
    var override = locationOverrideFromQuery();
    if (override) {
      userPos = override;
      locationState = "override";
      onPositionUpdate();
      return;
    }
    if (!("geolocation" in navigator)) {
      locationState = "unavailable";
      onPositionUpdate();
      return;
    }
    locationState = "requesting";
    navigator.geolocation.watchPosition(
      function (pos) {
        userPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        locationState = "granted";
        onPositionUpdate();
      },
      function (err) {
        locationState = err && err.code === 1 ? "denied" : "unavailable";
        onPositionUpdate();
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 5000 }
    );
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }

  var THEME_STORAGE_KEY = "vindobona_theme";

  function initThemeSwitch() {
    var wrap = document.getElementById("themeSwitch");
    if (!wrap) return;
    var current = "auto";
    try {
      var saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark" || saved === "light") current = saved;
    } catch (e) {}

    function applyActiveState() {
      wrap.querySelectorAll("button").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-theme-choice") === current);
      });
    }
    applyActiveState();

    wrap.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        current = b.getAttribute("data-theme-choice");
        if (current === "auto") {
          document.documentElement.removeAttribute("data-theme");
          try {
            window.localStorage.removeItem(THEME_STORAGE_KEY);
          } catch (e) {}
        } else {
          document.documentElement.setAttribute("data-theme", current);
          try {
            window.localStorage.setItem(THEME_STORAGE_KEY, current);
          } catch (e) {}
        }
        applyActiveState();
      });
    });
  }

  function start() {
    loadState();
    renderProgress();
    initThemeSwitch();
    renderExploreFilters();
    renderExplore();
    renderCollection();

    document.querySelectorAll("nav.tabbar button").forEach(function (b) {
      b.addEventListener("click", function () {
        selectTab(b.getAttribute("data-tab"));
      });
    });
    document.getElementById("scrim").addEventListener("click", closeSheet);
    document.getElementById("sheetClose").addEventListener("click", closeSheet);
    document.getElementById("progressRing").addEventListener("click", function () {
      selectTab("collection");
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && activeId) closeSheet();
    });

    requestLocation();
    registerServiceWorker();
    // Otevírací doby se mění s časem, tak jednou za minutu překreslit.
    window.setInterval(function () {
      renderExplore();
      if (activeId) renderSheet();
    }, 60000);

    window.LovciAlbum = {
      get: function () {
        return JSON.parse(JSON.stringify(caught));
      },
      replace: function (next) {
        var same = JSON.stringify(next || {}) === JSON.stringify(caught);
        caught = JSON.parse(JSON.stringify(next || {}));
        saveState();
        if (!same) rerenderAll();
      },
      toast: showToast,
    };
    emitAlbum("ready", {});
  }

  Promise.all([
    fetch("data/locations.json").then(function (r) {
      return r.json();
    }),
    fetch("data/events.json")
      .then(function (r) {
        return r.json();
      })
      .catch(function () {
        return [];
      }),
  ])
    .then(function (results) {
      LOCATIONS = results[0];
      EVENTS = results[1];
      start();
    })
    .catch(function (err) {
      console.error("Nepodařilo se načíst data aplikace", err);
    });
})();
