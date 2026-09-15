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
  var RARITY_LABEL = { common: "Běžný", rare: "Vzácný", legendary: "Legendární" };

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

  function nextEventDateLabel(loc) {
    var events = upcomingEventsFor(loc.id);
    if (!events.length) return null;
    var d = new Date(events[0].date + "T00:00:00");
    return "Nejbližší termín: " + d.getDate() + ". " + (d.getMonth() + 1) + ".";
  }

  var exploreFilter = "all";
  var FILTER_OPTIONS = [
    { key: "all", label: "Vše" },
    { key: "reach", label: "V dosahu" },
    { key: "permanent", label: "Trvale" },
    { key: "seasonal", label: "Sezónně" },
    { key: "byArrangement", label: "Po domluvě" },
    { key: "eventOnly", label: "Jen akce" },
  ];

  function matchesFilter(loc) {
    if (exploreFilter === "all") return true;
    if (exploreFilter === "reach") return canCatch(loc);
    return loc.status === exploreFilter;
  }

  function activeFilterOption() {
    return FILTER_OPTIONS.filter(function (o) {
      return o.key === exploreFilter;
    })[0];
  }

  function closeFilterMenu() {
    var menu = document.getElementById("exploreFilters");
    var btn = document.getElementById("filterMenuBtn");
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
  }

  function openFilterMenu() {
    var menu = document.getElementById("exploreFilters");
    var btn = document.getElementById("filterMenuBtn");
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
  }

  function renderExploreFilters() {
    var menu = document.getElementById("exploreFilters");
    menu.innerHTML = "";
    FILTER_OPTIONS.forEach(function (opt) {
      var item = el(
        "button",
        exploreFilter === opt.key ? "active" : "",
        '<span>' + opt.label + '</span><span class="check">✓</span>'
      );
      item.setAttribute("type", "button");
      item.addEventListener("click", function () {
        exploreFilter = opt.key;
        renderExploreFilters();
        renderExplore();
        closeFilterMenu();
      });
      menu.appendChild(item);
    });
    var label = document.getElementById("filterActiveLabel");
    var active = activeFilterOption();
    label.textContent = active && active.key !== "all" ? active.label : "";
  }

  function initFilterMenu() {
    var btn = document.getElementById("filterMenuBtn");
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var menu = document.getElementById("exploreFilters");
      if (menu.hidden) openFilterMenu();
      else closeFilterMenu();
    });
    document.addEventListener("click", function (ev) {
      var menu = document.getElementById("exploreFilters");
      if (!menu.hidden && !menu.contains(ev.target) && ev.target !== btn) closeFilterMenu();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") closeFilterMenu();
    });
  }

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  // Custom role="button" elements (divs, since they contain nested links a
  // <button> can't legally hold) don't get free keyboard activation the way
  // a native <button> does — browsers only do that for real button/link
  // elements. This wires Enter/Space to behave like a click, same as native.
  function bindActivate(node, handler) {
    node.addEventListener("click", handler);
    node.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        handler(ev);
      }
    });
  }

  function renderProgress() {
    var caughtCount = Object.keys(caught).length;
    var pct = LOCATIONS.length ? Math.round((caughtCount / LOCATIONS.length) * 100) : 0;
    var fill = document.getElementById("progressBarFill");
    if (fill) fill.style.width = pct + "%";
    document.getElementById("progressCount").textContent = "Chyceno " + caughtCount + " z " + LOCATIONS.length;
    var aboutCount = document.getElementById("locationCountAbout");
    if (aboutCount) aboutCount.textContent = LOCATIONS.length;
  }

  // A location is catchable either at its own home coordinates, or wherever an
  // upcoming dated event places it (e.g. a depot's locomotive making a guest
  // appearance at a festival in another city) — whichever is nearer. This
  // covers both "no fixed site at all" placeholders (parni-sobota, nostalgic)
  // and normal locations whose locomotive occasionally travels for an event.
  function catchTarget(loc) {
    var candidates = [loc].concat(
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
    var target = catchTarget(loc);
    return haversineKm(userPos.lat, userPos.lon, target.lat, target.lon);
  }

  function distanceLabel(loc) {
    var km = distanceKm(loc);
    if (km == null) {
      if (locationState === "denied") return "Poloha nepovolena";
      if (locationState === "unavailable") return "Poloha nedostupná";
      if (locationState === "requesting" || locationState === "idle") return "Zjišťuji polohu…";
      return "Pro vzdálenost povolte polohu";
    }
    return "~" + (km < 10 ? km.toFixed(km < 1 ? 2 : 1) : Math.round(km)) + " km daleko";
  }

  function canCatch(loc) {
    var km = distanceKm(loc);
    return km != null && km <= CATCH_RADIUS_KM;
  }

  function renderExplore() {
    var list = document.getElementById("exploreList");
    list.innerHTML = "";
    // Only not-yet-caught locations — once caught, a location lives in Sbírka
    // instead, so this list doesn't grow forever with things already found.
    var uncaught = LOCATIONS.filter(function (loc) {
      return !caught[loc.id];
    });
    var items = uncaught.filter(matchesFilter);
    // Nearest first. Locations we can't measure yet (no fix or no userPos)
    // sort to the end, keeping their original relative order.
    items.sort(function (a, b) {
      var da = distanceKm(a);
      var db = distanceKm(b);
      if (da == null && db == null) return 0;
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db;
    });
    if (items.length === 0) {
      list.innerHTML =
        uncaught.length === 0
          ? '<div class="empty-state">Chytili jste je všechny! Podívejte se do <strong>Sbírky</strong>.</div>'
          : '<div class="empty-state">Žádné místo neodpovídá filtru.<br>Zkuste jiný.</div>';
      return;
    }
    items.forEach(function (loc) {
      var card = el("div", "loco-card");
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("data-id", loc.id);
      var reachable = canCatch(loc);
      var eventLabel = nextEventDateLabel(loc);
      var statusText = reachable ? "V dosahu" : eventLabel || STATUS_LABEL[loc.status];
      card.innerHTML =
        '<div class="sign"><h3>' +
        loc.name +
        '</h3><span class="rarity-chip rarity-' +
        loc.rarity +
        '">' +
        RARITY_LABEL[loc.rarity] +
        "</span></div>" +
        '<div class="card-body">' +
        '<div class="code-row"><span class="code">' +
        loc.code +
        "</span><span>&middot;</span><span>" +
        loc.wheel +
        "</span></div>" +
        '<p class="desc">' +
        loc.desc +
        "</p>" +
        '<div class="meta-row">' +
        '<span class="status-chip ' +
        (reachable ? "status-caught" : "status-" + loc.status) +
        '">' +
        statusText +
        "</span>" +
        '<span class="dist">' +
        distanceLabel(loc) +
        "</span></div>" +
        (loc.source ? '<div class="card-source">' + sourceLinkHTML(loc) + "</div>" : "") +
        "</div>";
      bindActivate(card, function () {
        openSheet(loc.id);
      });
      list.appendChild(card);
    });
  }

  function renderCollection() {
    var area = document.getElementById("collectionArea");
    var caughtCount = Object.keys(caught).length;
    if (caughtCount === 0) {
      area.innerHTML =
        '<div class="empty-state">Zatím žádný ulovaný vlak.<br>Přejděte na <strong>Prozkoumat</strong> a chyťte svůj první vlak.</div>';
      return;
    }
    var grid = el("div", "collection-grid");
    LOCATIONS.forEach(function (loc) {
      var isCaught = !!caught[loc.id];
      var card = el("div", "stamp-card" + (isCaught ? " caught rarity-" + loc.rarity : " locked"));
      var initials = loc.name
        .replace(/[^A-Za-z0-9À-ž]+/g, " ")
        .trim()
        .split(" ")
        .slice(0, 2)
        .map(function (w) {
          return w[0];
        })
        .join("")
        .toUpperCase();
      card.innerHTML =
        '<div class="rosette">' +
        (isCaught ? initials : "?") +
        '</div><div class="name">' +
        (isCaught ? loc.name : "Zatím nechyceno") +
        "</div>" +
        (isCaught ? '<div class="when">' + new Date(caught[loc.id]).toLocaleDateString("cs-CZ") + "</div>" : "");
      if (isCaught) {
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");
        bindActivate(card, function () {
          openSheet(loc.id);
        });
      }
      grid.appendChild(card);
    });
    area.innerHTML = "";
    area.appendChild(grid);
  }

  // Many `source` strings were written as citations ("ntm.cz — note about X"
  // or "a.cz; b.cz — note"), not clean URLs — take the first token before a
  // list separator/annotation dash and make sure it has a scheme, so the
  // link actually points somewhere instead of a broken relative path.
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
    return (
      '<a class="source-link" href="' +
      href +
      '" target="_blank" rel="noopener" onclick="event.stopPropagation()">zdroj ↗</a>'
    );
  }

  function renderCalendar() {
    var area = document.getElementById("calendarArea");
    var events = upcomingEvents();
    if (events.length === 0) {
      area.innerHTML =
        '<div class="empty-state">Momentálně nemáme žádné potvrzené nadcházející termíny.<br>Zkuste to prosím později.</div>';
      return;
    }
    var list = el("div", "event-list");
    events.forEach(function (e) {
      var loc = locationById(e.locationId);
      var d = new Date(e.date + "T00:00:00");
      var card = el("div", "event-card");
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.innerHTML =
        '<div class="event-date"><span class="day">' +
        d.getDate() +
        '</span><span class="mon">' +
        MONTHS_CZ[d.getMonth()] +
        "</span></div>" +
        '<div class="event-body"><p class="title">' +
        (e.title || (loc ? loc.name : "")) +
        '</p><p class="place">' +
        (loc ? loc.name : "") +
        (sourceLinkHTML(e) ? " &middot; " + sourceLinkHTML(e) : "") +
        "</p></div>";
      bindActivate(card, function () {
        if (loc) openSheet(loc.id);
      });
      list.appendChild(card);
    });
    area.innerHTML = "";
    area.appendChild(list);
  }

  function catchRowHTML(loc) {
    var isCaught = !!caught[loc.id];
    if (isCaught) {
      return (
        '<div class="catch-row"><button class="btn-catch" disabled>✓ Chyceno ' +
        new Date(caught[loc.id]).toLocaleDateString("cs-CZ") +
        '</button></div><button type="button" class="btn-uncatch" id="uncatchBtn">Vrátit zpět do Prozkoumat (chyba)</button>'
      );
    }
    var ready = canCatch(loc);
    var label = "Chytit";
    var helper = "Musíte být do " + Math.round(CATCH_RADIUS_KM * 1000) + " m od místa, abyste ho mohli chytit.";
    if (!ready) {
      var km = distanceKm(loc);
      if (km != null) {
        label = "Příliš daleko (" + (km < 10 ? km.toFixed(1) : Math.round(km)) + " km)";
      } else if (locationState === "denied") {
        label = "Povolte polohu";
        helper = "Pro chytání povolte přístup k poloze ve svém prohlížeči.";
      } else if (locationState === "unavailable") {
        label = "Poloha nedostupná";
        helper = "Vaše zařízení nepodporuje zjištění polohy — chytání na místě zatím nelze ověřit.";
      } else {
        label = "Zjišťuji polohu…";
        helper = "Chvilku strpení, hledáme vaši polohu.";
      }
    }
    return (
      '<div class="catch-row"><button class="btn-catch" id="catchBtn"' +
      (ready ? "" : " disabled") +
      ">" +
      label +
      "</button></div>" +
      '<p class="demo-note">' +
      helper +
      "</p>"
    );
  }

  function upcomingEventsHTML(loc) {
    var events = upcomingEventsFor(loc.id);
    if (events.length === 0) return "";
    var items = events
      .map(function (e) {
        var d = new Date(e.date + "T00:00:00");
        var hasCoords = typeof e.lat === "number" && typeof e.lon === "number";
        var place = "";
        if (hasCoords && userPos) {
          var eKm = haversineKm(userPos.lat, userPos.lon, e.lat, e.lon);
          place = "~" + eKm.toFixed(eKm < 1 ? 2 : 1) + " km daleko";
        }
        return (
          '<div class="event-card event-card-static"><div class="event-date"><span class="day">' +
          d.getDate() +
          '</span><span class="mon">' +
          MONTHS_CZ[d.getMonth()] +
          "</span></div>" +
          '<div class="event-body"><p class="title">' +
          (e.title || loc.name) +
          (place ? '</p><p class="place">' + place + "</p>" : "</p>") +
          '<p class="place">' +
          sourceLinkHTML(e) +
          "</p></div></div>"
        );
      })
      .join("");
    return (
      '<div class="event-upcoming"><p class="fact-label">Nejbližší termíny</p><div class="event-list">' +
      items +
      "</div></div>"
    );
  }

  function sheetInnerHTML(loc) {
    return (
      '<h2 id="sheetTitle">' +
      loc.name +
      '</h2><div class="code-row"><span class="code">' +
      loc.code +
      "</span><span>&middot;</span><span>" +
      loc.wheel +
      '</span></div><p class="desc">' +
      loc.desc +
      '</p><div class="facts">' +
      '<div class="fact"><div class="k">Rok výroby</div><div class="v">' +
      loc.built +
      '</div></div><div class="fact"><div class="k">Provozovatel</div><div class="v">' +
      loc.operator +
      '</div></div><div class="fact"><div class="k">Stav</div><div class="v">' +
      STATUS_LABEL[loc.status] +
      '</div></div><div class="fact"><div class="k">Vzdálenost</div><div class="v">' +
      distanceLabel(loc) +
      "</div></div></div>" +
      (loc.source ? '<p class="card-source">' + sourceLinkHTML(loc) + "</p>" : "") +
      upcomingEventsHTML(loc) +
      catchRowHTML(loc)
    );
  }

  function activeLocation() {
    return LOCATIONS.filter(function (l) {
      return l.id === activeId;
    })[0];
  }

  function renderSheet() {
    var loc = activeLocation();
    if (!loc) return;
    var content = document.getElementById("sheetContent");
    content.innerHTML = sheetInnerHTML(loc);
    if (!caught[loc.id]) {
      var btn = document.getElementById("catchBtn");
      if (btn) {
        btn.addEventListener("click", function () {
          doCatch(loc);
        });
      }
    } else {
      var unbtn = document.getElementById("uncatchBtn");
      if (unbtn) {
        unbtn.addEventListener("click", function () {
          doUncatch(loc);
        });
      }
    }
  }

  function openSheet(id) {
    activeId = id;
    renderSheet();
    document.getElementById("scrim").classList.add("show");
    document.getElementById("sheet").classList.add("show");
  }
  function closeSheet() {
    document.getElementById("scrim").classList.remove("show");
    document.getElementById("sheet").classList.remove("show");
    activeId = null;
  }

  function showToast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    window.clearTimeout(showToast._h);
    showToast._h = window.setTimeout(function () {
      t.classList.remove("show");
    }, 2200);
  }

  function doCatch(loc) {
    if (!canCatch(loc)) return; // safety net — button should already be disabled
    caught[loc.id] = new Date().toISOString();
    saveState();
    var fx = document.getElementById("stampFx");
    document.getElementById("stampMark").textContent = "Chyceno!";
    fx.classList.remove("play");
    void fx.offsetWidth;
    fx.classList.add("play");
    renderProgress();
    closeSheet();
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      showToast("Přidáno do sbírky: " + loc.name);
    }, 260);
  }

  function doUncatch(loc) {
    delete caught[loc.id];
    saveState();
    renderProgress();
    closeSheet();
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      showToast("Vráceno zpět do Prozkoumat: " + loc.name);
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
    initFilterMenu();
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
