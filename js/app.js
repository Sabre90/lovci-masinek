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
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function upcomingEvents() {
    var today = todayISO();
    return EVENTS.filter(function (e) {
      return e.date >= today;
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
    seasonal: "Sezónně",
    eventOnly: "Jen při akcích",
  };
  var WEEKDAYS_CZ = ["ne", "po", "út", "st", "čt", "pá", "so"];
  var MONTHS_FULL = ["Leden", "Únor", "Březen", "Duben", "Květen", "Červen", "Červenec", "Srpen", "Září", "Říjen", "Listopad", "Prosinec"];

  var LEVELS = [
    [0, "Začínající lovec"],
    [3, "Mladý výpravčí"],
    [10, "Pomocník strojvůdce"],
    [20, "Strojvůdce"],
    [40, "Mistr mašinek"],
    [70, "Legenda kolejí"],
  ];

  // Derive a picture "kind" from the free-text traction field, so every place
  // gets a colour + illustration without adding a new field to the data.
  function kindOf(loc) {
    var w = ((loc.wheel || "") + " " + (loc.code || "")).toLowerCase();
    if (/parn/.test(w)) return "steam";
    if (/elektr/.test(w)) return "electric";
    if (/motor|diesel|t\d{3}|m \d{3}/.test(w)) return "diesel";
    return "museum";
  }

  var ART = {
    steam:
      '<svg viewBox="0 0 64 64" fill="currentColor"><rect x="14" y="10" width="7" height="12" rx="1.5"/><circle cx="14" cy="7" r="3.5" opacity=".6"/><circle cx="20" cy="4" r="2.5" opacity=".4"/><rect x="8" y="22" width="34" height="16" rx="5"/><rect x="38" y="14" width="18" height="24" rx="3"/><rect x="42" y="18" width="10" height="8" rx="1.5" fill="#fff" opacity=".85"/><rect x="4" y="38" width="56" height="5" rx="2"/><circle cx="16" cy="48" r="7"/><circle cx="32" cy="48" r="7"/><circle cx="48" cy="49" r="5.5"/><circle cx="16" cy="48" r="2.5" fill="#fff" opacity=".7"/><circle cx="32" cy="48" r="2.5" fill="#fff" opacity=".7"/></svg>',
    diesel:
      '<svg viewBox="0 0 64 64" fill="currentColor"><path d="M6 20a6 6 0 0 1 6-6h40a6 6 0 0 1 6 6v20H6z"/><rect x="11" y="19" width="10" height="9" rx="2" fill="#fff" opacity=".85"/><rect x="25" y="19" width="10" height="9" rx="2" fill="#fff" opacity=".85"/><rect x="39" y="19" width="14" height="9" rx="2" fill="#fff" opacity=".85"/><rect x="4" y="40" width="56" height="5" rx="2"/><circle cx="16" cy="50" r="6"/><circle cx="48" cy="50" r="6"/></svg>',
    electric:
      '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 16l10-8 10 8M14 6h36" stroke-linecap="round"/><g fill="currentColor" stroke="none"><path d="M8 22a4 4 0 0 1 4-4h40a4 4 0 0 1 4 4v18H8z"/><rect x="13" y="22" width="9" height="8" rx="1.5" fill="#fff" opacity=".85"/><rect x="27" y="22" width="10" height="8" rx="1.5" fill="#fff" opacity=".85"/><rect x="42" y="22" width="9" height="8" rx="1.5" fill="#fff" opacity=".85"/><rect x="5" y="40" width="54" height="5" rx="2"/><circle cx="15" cy="50" r="5"/><circle cx="27" cy="50" r="5"/><circle cx="37" cy="50" r="5"/><circle cx="49" cy="50" r="5"/></g></svg>',
    museum:
      '<svg viewBox="0 0 64 64" fill="currentColor"><path d="M32 6 6 20h52z"/><rect x="8" y="22" width="48" height="4" rx="1"/><rect x="12" y="28" width="6" height="20"/><rect x="24" y="28" width="6" height="20"/><rect x="34" y="28" width="6" height="20"/><rect x="46" y="28" width="6" height="20"/><rect x="6" y="50" width="52" height="6" rx="1.5"/></svg>',
  };

  function artHTML(loc, cls) {
    var k = kindOf(loc);
    return '<div class="art kind-' + k + (cls ? " " + cls : "") + '" aria-hidden="true">' + ART[k] + "</div>";
  }

  function starsHTML(rarity) {
    var n = RARITY_STARS[rarity] || 1;
    var s = "";
    for (var i = 0; i < 3; i++) s += i < n ? "★" : '<span class="off">★</span>';
    return '<span class="stars" title="' + (RARITY_NAME[rarity] || "") + '">' + s + "</span>";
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

  // A location is catchable at its home coordinates or wherever an upcoming
  // dated event places it, whichever is nearer.
  function catchTarget(loc) {
    // Routes (heritage train services) list their stations in `stops`, so
    // a family can catch the train at any station along the way.
    var candidates = [loc].concat(
      loc.stops || [],
      upcomingEventsFor(loc.id).filter(function (e) {
        return typeof e.lat === "number" && typeof e.lon === "number";
      })
    );
    if (candidates.length === 1 || !userPos) return candidates[0];
    return candidates.reduce(function (best, c) {
      var dBest = haversineKm(userPos.lat, userPos.lon, best.lat, best.lon);
      var dC = haversineKm(userPos.lat, userPos.lon, c.lat, c.lon);
      return dC < dBest ? c : best;
    });
  }

  function distanceKm(loc) {
    if (!userPos) return null;
    var t = catchTarget(loc);
    return haversineKm(userPos.lat, userPos.lon, t.lat, t.lon);
  }

  function canCatch(loc) {
    var km = distanceKm(loc);
    return km != null && km <= CATCH_RADIUS_KM;
  }

  // ---------- Header progress ----------

  function renderProgress() {
    var n = Object.keys(caught).length;
    var total = LOCATIONS.length || 1;
    var C = 2 * Math.PI * 19;
    var fg = document.getElementById("ringFg");
    fg.style.strokeDasharray = C;
    fg.style.strokeDashoffset = C * (1 - n / total);
    document.getElementById("progressCount").textContent = n;
    document.getElementById("progressRing").setAttribute("aria-label", "Moje sbírka: " + n + " z " + LOCATIONS.length);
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
    { key: "reach", label: "📍 V dosahu" },
    { key: "permanent", label: "Každý den" },
    { key: "seasonal", label: "Sezónně" },
    { key: "eventOnly", label: "Při akcích" },
    { key: "byArrangement", label: "Po domluvě" },
    { key: "legendary", label: "★★★ Legendární" },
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
    var msg = null,
      warn = false;
    if (locationState === "idle" || locationState === "requesting") msg = "Hledám, kde jsi…";
    else if (locationState === "denied") {
      msg = "Bez polohy nevím, co je blízko. Povol ji v nastavení prohlížeče.";
      warn = true;
    } else if (locationState === "unavailable") {
      msg = "Polohu teď nejde zjistit. Zkus to venku nebo za chvíli.";
      warn = true;
    }
    box.innerHTML = msg ? '<div class="loc-banner' + (warn ? " warn" : "") + '"><span class="dot"></span>' + msg + "</div>" : "";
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
    var ready = canCatch(loc);
    var next = upcomingEventsFor(loc.id)[0];
    var meta = next ? "🗓️ Jede " + shortDate(next.date) : SHORT_STATUS[loc.status];
    var card = el(
      "div",
      "hero kind-" + kindOf(loc),
      '<div class="hero-art" aria-hidden="true">' +
        ART[kindOf(loc)] +
        "</div>" +
        '<div class="hero-label">' +
        (ready ? "Je tady! 🎉" : "Nejblíž k tobě") +
        "</div>" +
        "<h3>" +
        loc.name +
        "</h3>" +
        (km != null ? '<div class="hero-dist">' + kmText(km) + " <small>odsud</small></div>" : "") +
        '<div class="hero-meta">' +
        starsHTML(loc.rarity).replace('class="stars"', 'class="stars on-dark"') +
        " · " +
        meta +
        "</div>" +
        (ready ? '<button type="button" class="btn-big ready" id="heroCatch">Chytit!</button>' : "")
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
        doCatch(loc);
      });
  }

  function rowHTML(loc) {
    var km = distanceKm(loc);
    var ready = canCatch(loc);
    var next = upcomingEventsFor(loc.id)[0];
    var sub = ready
      ? '<span class="inreach">V dosahu, chyť ji!</span>'
      : next
      ? "🗓️ " + shortDate(next.date)
      : SHORT_STATUS[loc.status];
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
      list.innerHTML = '<div class="empty"><span class="big">🏆</span>Máš je všechny! Jsi opravdová legenda kolejí.</div>';
      return;
    }
    var hero = exploreFilter === "all" ? all[0] : null;
    renderHero(hero);
    var items = all.filter(matchesFilter).filter(function (l) {
      return l !== hero;
    });
    title.textContent = hero ? "Další mašinky" : items.length + " mašinek";
    if (items.length === 0) {
      list.innerHTML =
        exploreFilter === "reach"
          ? '<div class="empty"><span class="big">🧭</span>Teď tu žádná mašinka není. Vyber si výlet níž v seznamu.</div>'
          : '<div class="empty"><span class="big">🔍</span>Nic takového jsme nenašli.</div>';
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

  // ---------- Collection ----------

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
        "rarity-stats",
        ["common", "rare", "legendary"]
          .map(function (r) {
            return (
              '<div class="rstat"><div class="n">' +
              counts[r][0] +
              "/" +
              counts[r][1] +
              '</div><div class="l">' +
              "★★★".slice(0, RARITY_STARS[r]) +
              " " +
              RARITY_NAME[r] +
              "</div></div>"
            );
          })
          .join("")
      )
    );
    if (!Object.keys(caught).length) {
      area.appendChild(
        el("div", "empty", '<span class="big">📒</span>Album je zatím prázdné. Vyraz na první lov!')
      );
    }
    // Caught first (newest first), then locked slots.
    var ordered = LOCATIONS.slice().sort(function (a, b) {
      var ca = caught[a.id],
        cb = caught[b.id];
      if (ca && cb) return ca < cb ? 1 : -1;
      if (ca) return -1;
      if (cb) return 1;
      return 0;
    });
    var grid = el("div", "grid");
    ordered.forEach(function (loc) {
      var isCaught = !!caught[loc.id];
      var card = el(
        "div",
        "tcard " + (isCaught ? "caught r-" + loc.rarity : "locked"),
        artHTML(loc) +
          '<div class="tname">' +
          (isCaught ? loc.name : "???") +
          "</div>" +
          (isCaught ? starsHTML(loc.rarity) : "")
      );
      if (isCaught)
        bindActivate(card, function () {
          openSheet(loc.id);
        });
      grid.appendChild(card);
    });
    area.appendChild(grid);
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
    return '<a class="src" href="' + href + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">zdroj ↗</a>';
  }

  // ---------- Calendar ----------

  function eventHTML(e, title, place) {
    var d = new Date(e.date + "T00:00:00");
    return (
      '<div class="date-bubble"><span class="d">' +
      d.getDate() +
      '</span><span class="w">' +
      WEEKDAYS_CZ[d.getDay()] +
      "</span></div>" +
      '<div><div class="event-title">' +
      title +
      '</div><div class="event-place">' +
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
        '<div class="empty"><span class="big">❄️</span>Teď v zimě nemáme potvrzené žádné jízdy. Mezitím můžeš vyrazit do muzeí, ta jsou otevřená celý rok.</div>';
      return;
    }
    var lastMonth = null,
      list = null;
    events.forEach(function (e) {
      var d = new Date(e.date + "T00:00:00");
      var mk = d.getFullYear() * 12 + d.getMonth();
      if (mk !== lastMonth) {
        area.appendChild(el("div", "month", MONTHS_FULL[d.getMonth()] + " " + d.getFullYear()));
        list = el("div", "event-list");
        area.appendChild(list);
        lastMonth = mk;
      }
      var loc = locationById(e.locationId);
      var place = (loc ? loc.name : "") + (sourceLinkHTML(e) ? " · " + sourceLinkHTML(e) : "");
      var card = el("div", "event", eventHTML(e, e.title || (loc ? loc.name : ""), place));
      if (loc)
        bindActivate(card, function () {
          openSheet(loc.id);
        });
      list.appendChild(card);
    });
  }

  // ---------- Detail sheet ----------

  function catchBlockHTML(loc) {
    if (caught[loc.id]) {
      return (
        '<button class="btn-big done" disabled>✓ Chyceno ' +
        new Date(caught[loc.id]).toLocaleDateString("cs-CZ") +
        "</button>" +
        '<button type="button" class="btn-link" id="uncatchBtn">Omyl? Vrátit zpět</button>'
      );
    }
    if (canCatch(loc)) {
      return '<button class="btn-big ready" id="catchBtn">Chytit!</button>';
    }
    var km = distanceKm(loc);
    var label, help;
    if (km != null) {
      label = "Ještě " + kmText(km);
      help = "Až budeš do " + Math.round(CATCH_RADIUS_KM * 1000) + " m, tlačítko se rozsvítí.";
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
    return '<button class="btn-big" disabled>' + label + '</button><p class="catch-help">' + help + "</p>";
  }

  function sheetEventsHTML(loc) {
    var events = upcomingEventsFor(loc.id);
    if (!events.length) return "";
    return (
      '<h3 class="section-h">Kdy jede</h3><div class="event-list">' +
      events
        .map(function (e) {
          var place = sourceLinkHTML(e);
          if (typeof e.lat === "number" && userPos) {
            place = kmText(haversineKm(userPos.lat, userPos.lon, e.lat, e.lon)) + " odsud" + (place ? " · " + place : "");
          }
          return '<div class="event static">' + eventHTML(e, e.title || loc.name, place) + "</div>";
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
    return (
      '<div class="sheet-hero kind-' +
      k +
      '"><div class="hero-art" aria-hidden="true">' +
      ART[k] +
      '</div><span class="badge">' +
      "★★★".slice(0, RARITY_STARS[loc.rarity] || 1) +
      " " +
      RARITY_NAME[loc.rarity] +
      '</span><h2 id="sheetTitle">' +
      loc.name +
      "</h2></div>" +
      '<div class="sheet-body">' +
      '<p class="desc">' +
      loc.desc +
      "</p>" +
      '<div class="quick"><span class="qchip">🗓️ ' +
      SHORT_STATUS[loc.status] +
      "</span>" +
      (loc.built && /\d/.test(loc.built) ? '<span class="qchip">🕰️ ' + loc.built + "</span>" : "") +
      (distanceKm(loc) != null ? '<span class="qchip">📍 ' + kmText(distanceKm(loc)) + "</span>" : "") +
      "</div>" +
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
    var btn = document.getElementById("catchBtn");
    if (btn)
      btn.addEventListener("click", function () {
        doCatch(loc);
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

  function playCatchFx() {
    var fx = document.getElementById("stampFx");
    var burst = document.getElementById("burst");
    var colors = ["#e4473a", "#ffc542", "#2fa565", "#3a86d6", "#8a5cf6"];
    burst.innerHTML = "";
    for (var i = 0; i < 28; i++) {
      var p = document.createElement("i");
      var ang = (Math.PI * 2 * i) / 28 + Math.random() * 0.3;
      var dist = 120 + Math.random() * 120;
      p.style.setProperty("--dx", Math.cos(ang) * dist + "px");
      p.style.setProperty("--dy", Math.sin(ang) * dist + "px");
      p.style.background = colors[i % colors.length];
      burst.appendChild(p);
    }
    fx.classList.remove("play");
    void fx.offsetWidth;
    fx.classList.add("play");
    if (navigator.vibrate) navigator.vibrate([40, 60, 80]);
  }

  function doCatch(loc) {
    if (!canCatch(loc)) return;
    caught[loc.id] = new Date().toISOString();
    saveState();
    playCatchFx();
    renderProgress();
    closeSheet();
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      showToast("Nová mašinka ve sbírce: " + loc.name);
    }, 300);
  }

  function doUncatch(loc) {
    delete caught[loc.id];
    saveState();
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
