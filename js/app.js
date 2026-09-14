(function () {
  "use strict";

  var STORAGE_KEY = "vindobona_v1";

  var STATUS_LABEL = {
    permanent: "K vidění denně",
    byArrangement: "Návštěva po domluvě",
    seasonal: "Jezdí sezónně",
    eventOnly: "Pouze při akcích — sledujte kalendář",
  };
  var RARITY_LABEL = { common: "Běžný", rare: "Vzácný", legendary: "Legendární" };

  var LOCATIONS = [];
  var caught = {}; // id -> iso date string
  var userPos = null;
  var activeId = null;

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

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function renderDots() {
    var wrap = document.getElementById("stampDots");
    wrap.innerHTML = "";
    LOCATIONS.forEach(function (loc) {
      var d = el("span", "stamp-dot" + (caught[loc.id] ? " on" : ""));
      wrap.appendChild(d);
    });
    document.getElementById("progressCount").textContent =
      "Chyceno " + Object.keys(caught).length + " z " + LOCATIONS.length;
  }

  function distanceLabel(loc) {
    if (!userPos) return "Pro vzdálenost povolte polohu";
    var km = haversineKm(userPos.lat, userPos.lon, loc.lat, loc.lon);
    return "~" + (km < 10 ? km.toFixed(1) : Math.round(km)) + " km daleko";
  }

  function renderExplore() {
    var list = document.getElementById("exploreList");
    list.innerHTML = "";
    LOCATIONS.forEach(function (loc) {
      var isCaught = !!caught[loc.id];
      var card = el("button", "loco-card");
      card.setAttribute("type", "button");
      card.setAttribute("data-id", loc.id);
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
        (isCaught ? "status-caught" : "status-" + loc.status) +
        '">' +
        (isCaught ? "✓ Chyceno" : STATUS_LABEL[loc.status]) +
        "</span>" +
        '<span class="dist">' +
        distanceLabel(loc) +
        "</span></div></div>";
      card.addEventListener("click", function () {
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
      grid.appendChild(card);
    });
    area.innerHTML = "";
    area.appendChild(grid);
  }

  function openSheet(id) {
    activeId = id;
    var loc = LOCATIONS.filter(function (l) {
      return l.id === id;
    })[0];
    if (!loc) return;
    var isCaught = !!caught[id];
    var content = document.getElementById("sheetContent");
    content.innerHTML =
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
      '</div></div></div><div class="catch-row">' +
      (isCaught
        ? '<button class="btn-catch" disabled>✓ Chyceno ' +
          new Date(caught[id]).toLocaleDateString("cs-CZ") +
          "</button>"
        : '<button class="btn-catch" id="catchBtn">Chytit</button>') +
      "</div>" +
      (isCaught
        ? ""
        : '<p class="demo-note">Tip: chytání zatím není vázané na polohu, takže to můžete zkusit odkudkoli — do budoucna přibude ověření polohy na místě.</p>');

    if (!isCaught) {
      document.getElementById("catchBtn").addEventListener("click", function () {
        doCatch(loc);
      });
    }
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
    caught[loc.id] = new Date().toISOString();
    saveState();
    var fx = document.getElementById("stampFx");
    document.getElementById("stampMark").textContent = "Chyceno!";
    fx.classList.remove("play");
    void fx.offsetWidth;
    fx.classList.add("play");
    renderDots();
    closeSheet();
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      showToast("Přidáno do sbírky: " + loc.name);
    }, 260);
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
  }

  function requestLocation() {
    if (!("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        userPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        renderExplore();
      },
      function () {
        /* zamítnuto nebo nedostupné — zůstává ruční režim */
      },
      { timeout: 6000 }
    );
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }

  function start() {
    loadState();
    renderDots();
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

  fetch("data/locations.json")
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      LOCATIONS = data;
      start();
    })
    .catch(function (err) {
      console.error("Nepodařilo se načíst seznam lokací", err);
    });
})();
