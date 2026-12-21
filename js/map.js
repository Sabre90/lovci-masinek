// Mapa: všechna místa s mašinkami a co se na nich děje dnes.
// Leaflet (vendor/leaflet) se načte až při prvním otevření záložky Mapa,
// podklad jsou dlaždice OpenStreetMap (s povinným uvedením autorů).
(function () {
  "use strict";
  var t = window.LM_I18N.t;

  var TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  var ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">' + t("přispěvatelé OpenStreetMap") + "</a>";
  var DETAIL_ZOOM = 9; // od tohoto přiblížení ukazujeme obrázky mašinek, jinak jen tečky
  var CZ_BOUNDS = [
    [48.55, 12.09],
    [51.06, 18.86],
  ];

  var A = null; // window.LM_APP
  var S = window.LM_SCHEDULE;
  var map = null;
  var layers = null; // { routes, places, me }
  var shown = false;
  var onlyToday = false;
  var loading = null;
  var didFit = false;

  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "vendor/leaflet/leaflet.css";
      document.head.appendChild(css);
      var js = document.createElement("script");
      js.src = "vendor/leaflet/leaflet.js";
      js.onload = function () {
        resolve();
      };
      js.onerror = function () {
        loading = null;
        reject(new Error("leaflet"));
      };
      document.head.appendChild(js);
    });
    return loading;
  }

  // ---------- Co se kde děje dnes ----------

  function eventsToday(loc) {
    var today = A.todayISO();
    return A.events().filter(function (e) {
      return e.locationId === loc.id && e.date <= today && today <= (e.endDate || e.date);
    });
  }

  // { now: okno právě běží, later: dnes ještě bude, event: dnes je akce, ride }
  function todayInfo(loc) {
    var t = A.now();
    var day = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    // Místa „po domluvě“ s jen odhadnutou dobou na mapě jako „dnes“ neukazujeme,
    // bez domluvy by tam rodina mohla přijet zbytečně.
    var wins = S.windowsOn(loc, A.events(), day)
      .concat(S.openNow(loc, A.events(), t))
      .filter(function (w) {
        return w.kind === "event" || !w.approx || loc.status === "permanent";
      });
    var openNow = wins.filter(function (w) {
      return w.start <= t && t < w.end;
    })[0];
    var later = wins.filter(function (w) {
      return w.start > t;
    }).sort(function (a, b) {
      return a.start - b.start;
    })[0];
    var evs = eventsToday(loc);
    var w = openNow || later || null;
    return {
      now: !!openNow,
      later: later || null,
      today: !!(openNow || later || evs.length),
      event: evs[0] || null,
      ride: A.isRide(loc, w),
    };
  }

  function todayLabel(loc, info) {
    if (info.now) return info.ride ? t("Teď jede") : t("Teď otevřeno");
    if (info.later) {
      var when = S.whenShort(info.later.start, A.now(), info.later.approx);
      return info.ride ? t("Jede {when}", { when: when }) : t("Otevře {when}", { when: when });
    }
    if (info.event) return t("Dnes byla akce");
    if (A.isDormant(loc)) return t("Zatím bez termínu");
    return "";
  }

  // Obrázek na značce: mašinka, která tu dnes jede, jinak ještě nechycená
  // domácí mašinka, jinak jakákoli domácí; místo bez mašinek má kresbu místa.
  function pictureFor(loc) {
    var pick = A.todaysEventVehicles(loc)[0];
    if (!pick) {
      var home = A.vehiclesAt(loc);
      pick =
        home.filter(function (v) {
          return !A.isCaught(A.vKey(v));
        })[0] || home[0];
    }
    if (pick && window.Pictures) return { kind: A.vehicleKind(pick), svg: window.Pictures.svg(pick), cls: "vpic" };
    return { kind: A.kindOf(loc), svg: A.artSVG(loc), cls: "" };
  }

  // ---------- Značky ----------

  function markerIcon(loc, info, detailed) {
    var done = A.placeDone(loc);
    var state = info.now ? " is-now" : info.today ? " is-today" : A.isDormant(loc) ? " is-dormant" : "";
    if (!detailed) {
      return L.divIcon({
        className: "lm-pin-wrap",
        html:
          '<span class="lm-dot kind-' + pictureFor(loc).kind + state + (done ? " is-done" : "") + '"></span>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
    }
    var pic = pictureFor(loc);
    var tag = info.now ? (info.ride ? t("Jede") : t("Otevřeno")) : info.today ? t("Dnes") : "";
    return L.divIcon({
      className: "lm-pin-wrap",
      html:
        '<span class="lm-pin kind-' + pic.kind + state + (done ? " is-done" : "") + '">' +
        (tag ? '<span class="lm-tag">' + tag + "</span>" : "") +
        '<span class="lm-pic ' + pic.cls + '">' + pic.svg + "</span>" +
        (done ? '<span class="lm-done" title="' + t("Chyceno") + '">' + CHECK + "</span>" : "") +
        "</span>",
      iconSize: [64, 50],
      iconAnchor: [32, 50],
    });
  }

  var CHECK =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.5l3.2 3.2L15 6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function routePoints(loc) {
    return (loc.stops || []).map(function (s) {
      return [s.lat, s.lon];
    });
  }

  function drawRoute(loc, info) {
    var pts = routePoints(loc);
    if (pts.length < 2) return;
    var cls = info.today ? "lm-route is-today" : "lm-route";
    // Železnice jako na staré mapě: tmavá linka s bílými přerušovanými pražci.
    L.polyline(pts, { className: cls + " lm-route-base", weight: 7, interactive: false }).addTo(layers.routes);
    L.polyline(pts, { className: cls + " lm-route-ties", weight: 3, dashArray: "7 7", interactive: false }).addTo(layers.routes);
    (loc.stops || []).forEach(function (s) {
      L.circleMarker([s.lat, s.lon], { radius: 4, className: "lm-stop", weight: 2 })
        .bindTooltip(s.name, { direction: "top", className: "lm-tip" })
        .addTo(layers.routes);
    });
  }

  function rank(info) {
    return info.now ? 2 : info.today ? 1 : 0;
  }

  function placeMarker(e, detailed) {
    var loc = e.loc,
      info = e.info;
    var m = L.marker(e.p, {
      icon: markerIcon(loc, info, detailed),
      title: loc.name,
      alt: loc.name,
      keyboard: true,
      riseOnHover: true,
      zIndexOffset: info.now ? 2000 : info.today ? 1000 : 0,
    });
    var label = todayLabel(loc, info);
    m.bindTooltip(loc.name + (label ? " · " + label : ""), { direction: "top", offset: [0, detailed ? -48 : -10], className: "lm-tip" });
    m.on("click", function () {
      A.openSheet(loc.id);
    });
    m.addTo(layers.places);
  }

  function clusterMarker(g) {
    var best = g.items.reduce(function (m, e) {
      return Math.max(m, rank(e.info));
    }, 0);
    var state = best === 2 ? " is-now" : best === 1 ? " is-today" : "";
    var pts = g.items.map(function (e) {
      return e.p;
    });
    var names = g.items
      .map(function (e) {
        return e.loc.name;
      })
      .filter(function (n, i, arr) {
        return arr.indexOf(n) === i;
      });
    var n = g.items.length;
    var m = L.marker(pts[0], {
      icon: L.divIcon({
        className: "lm-pin-wrap",
        html: '<span class="lm-cluster' + state + '">' + n + "</span>",
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      }),
      title: t("Víc míst ({n}), přibliž", { n: n }),
      alt: t("Víc míst ({n}), přibliž", { n: n }),
      keyboard: true,
      zIndexOffset: 500 + best * 1000,
    });
    m.bindTooltip(names.slice(0, 4).join(", ") + (names.length > 4 ? " …" : ""), { direction: "top", offset: [0, -20], className: "lm-tip" });
    m.on("click", function () {
      var b = L.latLngBounds(pts);
      var z = Math.min(map.getBoundsZoom(b, false, L.point(60, 60)), map.getMaxZoom());
      if (z <= map.getZoom()) z = map.getZoom() + 2;
      if (map.getZoom() >= 16) {
        A.openSheet(g.items[0].loc.id);
        return;
      }
      map.setView(b.getCenter(), Math.min(z, 17));
    });
    m.addTo(layers.places);
  }

  function render() {
    if (!map) return;
    var detailed = map.getZoom() >= DETAIL_ZOOM;
    layers.routes.clearLayers();
    layers.places.clearLayers();
    var todayCount = 0;
    var entries = [];
    A.locations().forEach(function (loc) {
      var info = todayInfo(loc);
      if (info.today) todayCount++;
      if (onlyToday && !info.today) return;
      // Všechny akce jsou jinde: značka patří tam, ne na obvyklé místo.
      var moved = S.isMoved(loc, A.events(), A.todayISO());
      if (!moved) drawRoute(loc, info);
      var pts = moved
        ? S.allPlaces(loc, A.events(), A.todayISO()).map(function (p) {
            return [p.lat, p.lon];
          })
        : [[loc.lat, loc.lon]];
      // Akce s vlastním místem (např. jiné nádraží) dostane vlastní značku.
      if (!moved) eventsToday(loc).forEach(function (e) {
        if (typeof e.lat === "number") pts.push([e.lat, e.lon]);
      });
      pts.forEach(function (p) {
        entries.push({ loc: loc, info: info, p: p });
      });
    });
    // Blízké značky (třeba v Praze) se slijí do kolečka s počtem, ať se
    // nepřekrývají. Klik na kolečko mapu přiblíží.
    var R = detailed ? 58 : 24;
    var zoom = map.getZoom();
    entries.sort(function (a, b) {
      return rank(b.info) - rank(a.info);
    });
    var groups = [];
    entries.forEach(function (e) {
      var xy = map.project(e.p, zoom);
      var g = null;
      for (var i = 0; i < groups.length; i++) {
        if (groups[i].xy.distanceTo(xy) < R) {
          g = groups[i];
          break;
        }
      }
      if (g) g.items.push(e);
      else groups.push({ xy: xy, items: [e] });
    });
    groups.forEach(function (g) {
      if (g.items.length === 1) placeMarker(g.items[0], detailed);
      else clusterMarker(g);
    });
    renderMe();
    renderTodayList();
    var chip = document.querySelector('#mapFilters [data-f="today"] .n');
    if (chip) chip.textContent = todayCount;
  }

  function renderMe() {
    layers.me.clearLayers();
    var p = A.userPos();
    if (!p) return;
    L.circleMarker([p.lat, p.lon], { radius: 9, className: "lm-me", weight: 3, interactive: false }).addTo(layers.me);
  }

  // ---------- Seznam pod mapou: co je dnes ----------

  function renderTodayList() {
    var list = document.getElementById("mapToday");
    var title = document.getElementById("mapTodayTitle");
    if (!list) return;
    var items = A.locations()
      .map(function (loc) {
        return { loc: loc, info: todayInfo(loc) };
      })
      .filter(function (x) {
        return x.info.today;
      });
    var p = A.userPos();
    items.sort(function (a, b) {
      if (a.info.now !== b.info.now) return a.info.now ? -1 : 1;
      if (!!a.info.event !== !!b.info.event) return a.info.event ? -1 : 1;
      if (!p) return 0;
      return dist(p, a.loc) - dist(p, b.loc);
    });
    list.innerHTML = "";
    title.textContent = items.length ? t("Dnes se dá lovit") : t("Dnes je všude zavřeno");
    if (!items.length) {
      list.innerHTML = '<p class="empty">' + t("Dnes nic nejede ani není otevřeno. Kdy to bude, najdeš v jízdním řádu.") + "</p>";
      return;
    }
    items.forEach(function (x) {
      var row = A.el("div", "row", A.rowHTML(x.loc));
      A.bindActivate(row, function () {
        A.openSheet(x.loc.id);
      });
      list.appendChild(row);
    });
  }

  function dist(p, loc) {
    var dx = (loc.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180);
    var dy = loc.lat - p.lat;
    return dx * dx + dy * dy;
  }

  // ---------- Ovládání ----------

  var filtersReady = false;
  function initFilters() {
    if (filtersReady) return;
    filtersReady = true;
    var wrap = document.getElementById("mapFilters");
    wrap.querySelectorAll("button[data-f]").forEach(function (b) {
      b.addEventListener("click", function () {
        onlyToday = b.getAttribute("data-f") === "today";
        wrap.querySelectorAll("button[data-f]").forEach(function (x) {
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        render();
        if (onlyToday) fitToday();
      });
    });
    var me = document.getElementById("mapMe");
    me.addEventListener("click", function () {
      var p = A.userPos();
      if (p && map) map.setView([p.lat, p.lon], Math.max(map.getZoom(), 11));
      else if (window.LovciAlbum) window.LovciAlbum.toast(t("Polohu zatím neznám. Povol ji v nastavení prohlížeče."));
    });
  }

  // Po přepnutí na „Jen dnes“ ukázat všechna dnešní místa (a polohu dítěte).
  function fitToday() {
    if (!map) return;
    var pts = [];
    A.locations().forEach(function (loc) {
      if (!todayInfo(loc).today) return;
      pts.push([loc.lat, loc.lon]);
      (loc.stops || []).forEach(function (s) {
        pts.push([s.lat, s.lon]);
      });
    });
    if (!pts.length) return;
    var p = A.userPos();
    if (p) pts.push([p.lat, p.lon]);
    map.fitBounds(pts, { padding: [40, 40], maxZoom: 11 });
  }

  function fitStart() {
    if (didFit || !map) return;
    var p = A.userPos();
    if (p) {
      map.setView([p.lat, p.lon], 9);
      didFit = true;
    } else {
      map.fitBounds(CZ_BOUNDS, { padding: [8, 8] });
    }
  }

  function create() {
    var box = document.getElementById("mapBox");
    box.classList.remove("is-error");
    map = L.map(box, {
      zoomSnap: 0.5,
      minZoom: 6,
      maxZoom: 18,
      maxBounds: [
        [47.0, 10.0],
        [52.8, 21.0],
      ],
      attributionControl: true,
    });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    // CORS: service worker (sw.js) si pak může dlaždice uložit pro cestu
    // bez signálu. Kdyby server podkladu CORS přestal posílat, při chybách
    // na signálu a bez jediné načtené dlaždice přepneme na obyčejné načítání.
    var tiles = L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION, className: "lm-tiles", crossOrigin: true });
    var loadedTile = false;
    var tileErrors = 0;
    tiles.on("tileload", function () {
      loadedTile = true;
    });
    tiles.on("tileerror", function () {
      if (loadedTile || navigator.onLine === false || ++tileErrors < 4) return;
      map.removeLayer(tiles);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION, className: "lm-tiles", crossOrigin: false }).addTo(map);
    });
    tiles.addTo(map);
    layers = {
      routes: L.layerGroup().addTo(map),
      places: L.layerGroup().addTo(map),
      me: L.layerGroup().addTo(map),
    };
    // Při každém přiblížení znovu: shluky značek závisí na měřítku.
    map.on("zoomend", render);
    fitStart();
    render();
  }

  function visible(on) {
    shown = on;
    if (!on) return;
    A = window.LM_APP;
    if (!A || !A.locations().length) return;
    if (map) {
      map.invalidateSize();
      fitStart();
      render();
      return;
    }
    loadLeaflet()
      .then(function () {
        if (!map) create();
        window.setTimeout(function () {
          if (map) map.invalidateSize();
        }, 50);
      })
      .catch(function () {
        var box = document.getElementById("mapBox");
        box.classList.add("is-error");
        box.innerHTML = '<p class="empty">' + t("Mapu se teď nepodařilo načíst. Zkus to, až budeš na internetu.") + "</p>";
        renderTodayList();
      });
  }

  // Bez signálu: dlaždice jsou jen ty, které už telefon někdy načetl.
  function offlineNote() {
    var note = document.getElementById("mapOffline");
    if (note) note.hidden = navigator.onLine !== false;
  }
  window.addEventListener("online", offlineNote);
  window.addEventListener("offline", offlineNote);
  offlineNote();

  function refresh() {
    if (shown && map) render();
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (document.getElementById("mapFilters")) initFilters();
  });
  if (document.readyState !== "loading" && document.getElementById("mapFilters")) initFilters();

  window.LM_MAP = { visible: visible, refresh: refresh, _todayInfo: todayInfo };
})();
