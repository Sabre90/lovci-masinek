(function () {
  "use strict";

  // Texty jsou česky a t() je přeloží do zvoleného jazyka (js/i18n.js).
  var I = window.LM_I18N;
  var t = I.t,
    tn = I.tn;

  var STORAGE_KEY = "vindobona_v1";
  var CATCH_RADIUS_KM = 0.3; // must be within ~300m of a location to catch it

  var STATUS_LABEL = {
    permanent: t("K vidění denně"),
    byArrangement: t("Návštěva po domluvě"),
    seasonal: t("Jezdí sezónně"),
    eventOnly: t("Pouze při akcích — sledujte kalendář"),
  };

  var LOCATIONS = []; // jen aktivní místa (seznam, mapa, lovení)
  var ALL_LOCATIONS = []; // i vyřazená místa ("retired"): ať razítka v albu nezmizí
  var EVENTS = [];
  var UPDATED = null; // den poslední kontroly kalendáře (data/updated.json)
  var VEHICLES = [];
  var VEH_BY_ID = {};
  var LOC_BY_ID = {};
  var V = window.LM_VEHICLES;
  var Sets = window.LM_SETS;
  var SETS = []; // sady a odznaky (js/sets.js), počítají se z dat, viz allSets()
  var setsFor = null; // pro které mašinky jsou SETS spočítané
  var Voice = window.LM_VOICE;
  var Loan = window.LM_LOAN; // půjčené album (js/loan.js): vlastní se zatím nečte ani nepřepisuje
  var M = window.LM_MOMENTS; // zážitky a úkoly po chycení (js/moments.js)
  // Album: "v:<id>" = chycená lokomotiva, id místa = razítko navštíveného
  // místa (i všechny úlovky ze starší verze, kdy se chytala místa).
  var caught = {}; // klíč -> ISO datum
  var userPos = null;
  var active = null; // { type: "place" | "vehicle", id }
  var sheetBack = null; // odkud jsme do detailu lokomotivy přišli
  var UNDONE_KEY = "vindobona_undone"; // lokomotivy vrácené přes „Omyl“, převod je nevrací
  // idle | requesting | granted | denied | unavailable | override
  var locationState = "idle";

  function onLoan() {
    return !!(Loan && Loan.active());
  }

  function loanLocked(key) {
    return onLoan() && Loan.locked(key);
  }

  function loadState() {
    if (onLoan()) {
      caught = Loan.album();
      return;
    }
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) caught = JSON.parse(raw) || {};
    } catch (e) {
      caught = caught || {};
    }
    caught = migrateAlbum(caught);
  }

  function undoneList() {
    try {
      return JSON.parse(window.localStorage.getItem(UNDONE_KEY) || "[]") || [];
    } catch (e) {
      return [];
    }
  }
  function rememberUndone(k, on) {
    if (onLoan()) return;
    var l = undoneList().filter(function (x) {
      return x !== k;
    });
    if (on) l.push(k);
    try {
      window.localStorage.setItem(UNDONE_KEY, JSON.stringify(l));
    } catch (e) {}
  }

  // Starší alba: za chycené místo s jedinou známou lokomotivou přidá i její
  // známku. Přidané úlovky ohlásí, ať je záloha v účtu taky dostane.
  function migrateAlbum(album) {
    if (onLoan()) return album;
    var r = V.migrate(
      album,
      VEHICLES,
      ALL_LOCATIONS.map(function (l) {
        return l.id;
      }),
      undoneList()
    );
    if (r.added.length) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(r.album));
      } catch (e) {}
      window.setTimeout(function () {
        r.added.forEach(function (a) {
          emitAlbum("catch", { id: a.key, at: a.at });
        });
      }, 0);
    }
    return r.album;
  }

  // Mašinky, které patří do alba: bez těch, co už nejde chytit (stojí jen na
  // vyřazeném místě a žádná akce je nehlásí). Kdo takovou má, tomu zůstane
  // a počítá se mu dál.
  function albumVehicles() {
    return VEHICLES.filter(function (v) {
      return caught[V.key(v)] || !V.retired(v, LOC_BY_ID) || upcomingEventsWithVehicle(v).length;
    });
  }
  // Sady jen z mašinek, které v albu jsou (přepočítají se, když se to změní).
  function allSets() {
    if (!Sets) return [];
    var vs = albumVehicles();
    var k = vs
      .map(function (v) {
        return v.id;
      })
      .join();
    if (k !== setsFor) {
      SETS = Sets.build(vs, LOC_BY_ID);
      setsFor = k;
    }
    return SETS;
  }

  function vehicleCount() {
    return Object.keys(caught).filter(V.isVehicleKey).length;
  }
  function placeCount() {
    return Object.keys(caught).filter(function (k) {
      return !V.isVehicleKey(k) && LOC_BY_ID[k];
    }).length;
  }
  function saveState() {
    if (onLoan()) return; // úlovky si z událostí ukládá js/loan.js
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(caught));
    } catch (e) {}
  }

  // ---------- Album nesmí zmizet ----------
  // Bez účtu je album jen v úložišti prohlížeče. Safari ho po 7 dnech
  // používání bez klepnutí na náš web smaže, jiné prohlížeče při nedostatku
  // místa. Proto prohlížeč požádáme o trvalé uložení (navigator.storage.persist).
  // Safari a Chrome rozhodnou samy bez dotazu, Firefox se zeptá: tam jen
  // jednou a až po úlovku.
  var PERSIST_KEY = "vindobona_persist_asked";
  var OFFER_KEY = "vindobona_save_offer";
  function keepStorage(afterCatch) {
    var st = navigator.storage;
    if (!st || !st.persist || !st.persisted) return;
    if (/Firefox\//.test(navigator.userAgent)) {
      if (!afterCatch) return;
      try {
        if (window.localStorage.getItem(PERSIST_KEY)) return;
        window.localStorage.setItem(PERSIST_KEY, "1");
      } catch (e) {
        return;
      }
    }
    st.persisted()
      .then(function (ok) {
        return ok || st.persist();
      })
      .catch(function () {});
  }

  // Safari na Macu a každý prohlížeč na iPhonu a iPadu, mimo appku na ploše.
  function browserMayForget() {
    var ua = navigator.userAgent;
    var ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var safari = /Safari\//.test(ua) && !/Chrome|Chromium|Android|Edg/.test(ua);
    var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    return (ios || safari) && !standalone;
  }

  // Nabídka uložit album do účtu rodiče: jednou, po úlovku, jen bez přihlášení
  // (klíč vindobona_cloud_uid zapisuje js/cloud.js po přihlášení).
  function takeSaveOffer() {
    var cfg = window.LOVCI_CLOUD;
    if (onLoan() || !cfg || !cfg.firebase || !cfg.firebase.apiKey) return false;
    try {
      if (window.localStorage.getItem("vindobona_cloud_uid") || window.localStorage.getItem(OFFER_KEY)) return false;
      window.localStorage.setItem(OFFER_KEY, "1");
    } catch (e) {
      return false;
    }
    return true;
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

  function locationById(id) {
    return LOC_BY_ID[id];
  }

  function vehicleRarity(v) {
    return V.rarity(v, LOC_BY_ID);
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
  var RARITY_NAME = { common: t("Běžná"), rare: t("Vzácná"), legendary: t("Legendární") };

  var Levels = window.LM_LEVELS; // hodnosti, průkaz a diplomy (js/levels.js)

  // Picture "kind" derived from the free-text traction field.
  function kindOf(loc) {
    // Barva a obrázek podle mašinek, které tu opravdu bydlí, ať motorák
    // není u výtopny s parními stroji.
    var vs = V.at(VEHICLES, loc.id);
    if (vs.length) {
      var n = {};
      vs.forEach(function (v) {
        var k = vehicleKind(v);
        n[k] = (n[k] || 0) + 1;
      });
      return Object.keys(n).sort(function (a, b) {
        return n[b] - n[a];
      })[0];
    }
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

  function vehicleKind(v) {
    return v.kind === "railcar" ? "diesel" : v.kind;
  }

  // Kreslený obrázek konkrétní mašinky ve skutečných barvách (js/pictures.js),
  // aby ji poznaly i děti, které ještě neumí číst.
  function vArtHTML(v, cls) {
    return '<div class="art vpic kind-' + vehicleKind(v) + (cls ? " " + cls : "") + '" aria-hidden="true">' + Pictures.svg(v) + "</div>";
  }

  function vNameHTML(v) {
    return v.nickname ? v.nickname + ' <span class="vnum">' + v.number + "</span>" : v.number;
  }

  var STATE_LABEL = { operational: t("Jezdí"), repair: t("V opravě"), static: t("Vystavená") };

  // Mašinka, kterou místo ukazuje: dnes ohlášená na akci, jinak ta
  // nejzajímavější z nechycených (vzácnější, s přezdívkou), jinak z chycených.
  // Bez mašinek null.
  function placeVehicle(loc) {
    var pick = todaysEventVehicles(loc)[0];
    if (pick) return pick;
    var vs = V.at(VEHICLES, loc.id);
    var left = vs.filter(function (v) {
      return !caught[V.key(v)];
    });
    return mostInteresting(left.length ? left : vs);
  }

  function mostInteresting(vs) {
    var best = null,
      bestScore = -1;
    vs.forEach(function (v) {
      var sc = (RARITY_STARS[vehicleRarity(v)] || 1) * 2 + (v.nickname ? 1 : 0);
      if (sc > bestScore) {
        best = v;
        bestScore = sc;
      }
    });
    return best;
  }

  // Obrázek v řádku seznamu míst: větší, papír podle vzácnosti místa
  // a pod ním přezdívka mašinky (pokud ji má).
  function rowArtHTML(loc) {
    var v = placeVehicle(loc);
    var nick = v && v.nickname ? '<span class="row-nick">' + esc(v.nickname) + "</span>" : "";
    return '<div class="row-pic r-' + (loc.rarity || "common") + '">' + artHTML(loc) + nick + "</div>";
  }

  // Obrázek místa = jeho mašinka před kulisou podle druhu místa (muzeum,
  // výtopna, hory…, viz Pictures.sceneFor). Obal s třídou "scene" kulisu ořízne.
  function placeArtSVG(loc) {
    var v = placeVehicle(loc);
    return v ? Pictures.svg(v, { scene: Pictures.sceneFor(loc) }) : ART[kindOf(loc)];
  }

  function artHTML(loc, cls) {
    var v = placeVehicle(loc);
    if (v)
      return (
        '<div class="art vpic scene kind-' + vehicleKind(v) + (cls ? " " + cls : "") + '" aria-hidden="true">' +
        Pictures.svg(v, { scene: Pictures.sceneFor(loc) }) +
        "</div>"
      );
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
    return (km < 10 ? I.dec(km) : Math.round(km)) + " km";
  }

  function dateText(iso) {
    return new Date(iso).toLocaleDateString(I.locale());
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
    var places = S.allPlaces(loc, EVENTS, todayISO());
    if (!places.length) return null; // putovní akce bez ohlášeného místa
    var t = nearestPlace(places);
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

  function isDormant(loc) {
    return S.isDormant(loc, EVENTS, now());
  }

  function canCatch(loc) {
    return catchState(loc).ready;
  }

  // Muzeum je "zavřené", vlak "nejede".
  function isRide(loc, w) {
    return (w && w.kind === "event") || !!(loc.stops && loc.stops.length) || loc.status === "eventOnly";
  }

  // Akce, kvůli které se jede jinam než obvykle ({ place, lat, lon }), jinak null.
  function elsewhereEvent(loc, w) {
    return w && w.kind === "event" && w.event.place && S.isElsewhere(loc, w.event) ? w.event : null;
  }

  // Krátký text do seznamu a na lístek.
  function whenLabel(loc, st) {
    if (st.open) return st.open.kind === "event" || isRide(loc) ? t("Teď jede") : t("Teď otevřeno");
    if (st.next) {
      var when = S.whenShort(st.next.start, now(), st.next.approx);
      return isRide(loc, st.next) ? t("Jede {when}", { when: when }) : t("Otevřeno {when}", { when: when });
    }
    return t("Termín zatím neznáme");
  }

  // Do seznamu: místo „Termín zatím neznáme“ říct, jak to tu chodí.
  function rowWhen(loc, st) {
    if (st.open || st.next) {
      var away = elsewhereEvent(loc, st.open || st.next);
      return whenLabel(loc, st) + (away ? ", " + esc(away.place) : "");
    }
    if (loc.status === "eventOnly") return t("Jen při akcích, další zatím není ohlášená");
    if (loc.status === "byArrangement") return t("Po domluvě");
    if (loc.status === "seasonal") return t("Mimo sezónu");
    return "";
  }

  function closedText(loc, st) {
    var ride = isRide(loc, st.next);
    if (!st.next)
      return ride ? t("Teď tu nic nejede. Další jízdu zatím neznáme, sleduj jízdní řád.") : t("Teď je tu zavřeno. Další jízdu zatím neznáme, sleduj jízdní řád.");
    var when = S.whenText(st.next.start, now());
    // Dítě stojí u místa, ale příští akce je jinde: neposílat ho zpátky sem.
    var away = elsewhereEvent(loc, st.next);
    if (away && !nearAny(st.next.places)) return t("Teď tu nic nejede. Příští akce je {when} jinde: {place}.", { when: when, place: esc(away.place) });
    return ride ? t("Teď tu nic nejede, přijď {when}.", { when: when }) : t("Teď je tu zavřeno, přijď {when}.", { when: when });
  }

  // ---------- Header ----------

  function renderProgress() {
    var n = vehicleCount();
    var total = albumVehicles().length;
    document.getElementById("progressCount").textContent = n;
    document.getElementById("progressTotal").textContent = total;
    document.getElementById("progressRing").setAttribute("aria-label", t("Moje album: {n} mašinek z {total}", { n: n, total: total }));
    // Úroveň počítá mašinky i razítka míst, ať nikdo po přechodu nespadne níž.
    document.getElementById("levelName").textContent = Levels.status(caught, LOC_BY_ID).title;
    var about = document.getElementById("locationCountAbout");
    if (about) about.textContent = total;
  }

  // ---------- Explore ----------

  var exploreFilter = "all";
  // Seznam míst po kouscích: nejdřív nejbližších 10, další na tlačítko.
  var EXPLORE_PAGE = 10;
  var exploreShown = EXPLORE_PAGE;
  var FILTER_OPTIONS = [
    { key: "all", label: t("Vše") },
    { key: "reach", label: t("Tady a teď") },
    { key: "permanent", label: t("Každý den") },
    { key: "seasonal", label: t("V sezóně") },
    { key: "eventOnly", label: t("Při akcích") },
    { key: "byArrangement", label: t("Po domluvě") },
    { key: "legendary", label: t("Legendární") },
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
        exploreShown = EXPLORE_PAGE;
        renderExploreFilters();
        renderExplore();
      });
      wrap.appendChild(b);
    });
  }

  function renderLocationBanner() {
    var box = document.getElementById("locationBanner");
    var msg = null;
    if (locationState === "idle" || locationState === "requesting") msg = t("Hledám, kde právě jsi…");
    else if (locationState === "denied") {
      msg = t("Bez polohy nevím, co je blízko. Povol ji v nastavení prohlížeče.");
      if (/iPhone|iPad|iPod/.test(navigator.userAgent)) msg += " " + t("Na iPhonu: Nastavení → Soukromí a zabezpečení → Polohové služby → prohlížeč → Při používání aplikace.");
    }
    else if (locationState === "unavailable") msg = t("Polohu teď nejde zjistit. Zkus to venku nebo za chvíli.");
    box.innerHTML = msg ? '<p class="notice">' + msg + "</p>" : "";
  }

  // Místo je hotové, když má razítko a všechny jeho známé mašinky jsou chycené.
  function placeDone(l) {
    return (
      !!caught[l.id] &&
      V.at(VEHICLES, l.id).every(function (v) {
        return caught[V.key(v)];
      })
    );
  }

  function placeVehicleNote(l) {
    var vs = V.at(VEHICLES, l.id);
    if (!vs.length) return t("Jen razítko místa");
    var got = vs.filter(function (v) {
      return caught[V.key(v)];
    }).length;
    var word = tn(vs.length, "{n} mašinka", "{n} mašinky", "{n} mašinek");
    return word + (got ? t(", chyceno {n}", { n: got }) : "");
  }

  function sortedUncaught() {
    var items = LOCATIONS.filter(function (l) {
      return !placeDone(l);
    });
    // Místa bez ohlášené akce úplně dozadu, ať dítě nejede nadarmo. Když u něj
    // ale zrovna stojí, zůstane nahoře a dozví se, že tu teď nic nejede.
    var asleep = {};
    items.forEach(function (l) {
      asleep[l.id] = isDormant(l) && !nearAny(S.allPlaces(l, EVENTS, todayISO())) ? 1 : 0;
    });
    items.sort(function (a, b) {
      if (asleep[a.id] !== asleep[b.id]) return asleep[a.id] - asleep[b.id];
      // Místa, kde zatím žádnou mašinku neznáme (jen razítko), až za ostatní.
      var ea = V.at(VEHICLES, a.id).length ? 0 : 1,
        eb = V.at(VEHICLES, b.id).length ? 0 : 1;
      if (ea !== eb) return ea - eb;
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
    var when = st.near && !ready ? (isRide(loc, st.next) ? t("Teď nejede") : t("Teď zavřeno")) : whenLabel(loc, st);
    var note = st.near && !ready ? '<p class="ticket-note">' + closedText(loc, st) + "</p>" : "";
    var card = el(
      "div",
      "ticket kind-" + kindOf(loc),
      '<div class="ticket-top">' +
        '<span class="ticket-label">' +
        (ready ? t("Jsi na místě!") : st.near ? t("Jsi tady") : t("Nejbližší výlet")) +
        "</span>" +
        starsHTML(loc.rarity) +
        "</div>" +
        '<div class="ticket-art' + (placeVehicle(loc) ? " vpic scene" : "") + '">' +
        placeArtSVG(loc) +
        "</div>" +
        '<div class="ticket-perf" aria-hidden="true"></div>' +
        '<div class="ticket-body">' +
        "<h3>" +
        loc.name +
        "</h3>" +
        (placeVehicleNote(loc) ? '<p class="ticket-veh">' + placeVehicleNote(loc) + "</p>" : "") +
        '<div class="ticket-row"><span class="ticket-km">' +
        (km != null ? kmText(km) : "—") +
        '</span><span class="ticket-when">' +
        when +
        "</span></div>" +
        note +
        (ready ? '<button type="button" class="btn-catch" id="heroCatch">' + t("Jdu lovit!") + "</button>" : "") +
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
        openSheet(loc.id); // v detailu místa si dítě vybere mašinku, kterou vidí
      });
  }

  // V seznamu stačí název bez upřesnění v závorce na konci
  // („Lokomotivní depo Praha-Vršovice (parní lokomotiva …)“). Celý název je v detailu.
  function listName(name) {
    var s = String(name || "").replace(/\s*\([^()]*\)\s*$/, "");
    return s.length >= 6 ? s : name;
  }
  function rowHTML(loc) {
    var km = distanceKm(loc);
    var st = catchState(loc);
    var sub = st.ready ? '<b class="here">' + t("Jsi tady, lov začíná!") + "</b>" : st.near ? closedText(loc, st) : rowWhen(loc, st);
    var note = placeVehicleNote(loc);
    if (note) sub += (sub ? "<br>" : "") + '<span class="row-veh">' + note + "</span>";
    return (
      rowArtHTML(loc) +
      '<div class="row-main"><div class="row-name">' +
      listName(loc.name) +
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
    renderIntro();
    var all = sortedUncaught();
    var list = document.getElementById("exploreList");
    var title = document.getElementById("exploreTitle");
    list.innerHTML = "";
    if (all.length === 0) {
      renderHero(null);
      title.textContent = "";
      list.innerHTML = '<p class="empty">' + t("Všude jsi byl a všechno jsi chytil. Jsi opravdová legenda kolejí!") + "</p>";
      return;
    }
    var hero = exploreFilter === "all" ? all[0] : null;
    renderHero(hero);
    var items = all.filter(matchesFilter).filter(function (l) {
      return l !== hero;
    });
    title.textContent = hero ? t("Kam dál za mašinkami") : t("Nalezeno: {n}", { n: items.length });
    var legend = document.getElementById("starLegend");
    if (legend)
      legend.innerHTML = ["common", "rare", "legendary"]
        .map(function (r) {
          return '<span class="sl-item">' + starsHTML(r) + " " + RARITY_NAME[r].toLowerCase() + "</span>";
        })
        .join("");
    if (items.length === 0) {
      list.innerHTML =
        exploreFilter === "reach"
          ? '<p class="empty">' + t("Tady teď žádná mašinka není. Vyber si výlet ze seznamu.") + "</p>"
          : '<p class="empty">' + t("Nic takového tu zatím nemáme.") + "</p>";
      return;
    }
    items.slice(0, exploreShown).forEach(function (loc) {
      var row = el("div", "row", rowHTML(loc));
      bindActivate(row, function () {
        openSheet(loc.id);
      });
      list.appendChild(row);
    });
    var rest = items.length - exploreShown;
    if (rest > 0) {
      var more = el("button", "btn-plain explore-more", t("Ukázat další ({n})", { n: Math.min(rest, EXPLORE_PAGE) }));
      more.type = "button";
      more.addEventListener("click", function () {
        exploreShown += EXPLORE_PAGE;
        renderExplore();
      });
      list.appendChild(more);
    }
  }

  // ---------- Úvod pro nové ----------
  // Krátké „jak se hraje“ nahoře v Lovit, dokud nemá dítě první mašinku
  // a dokud ho nezavřou. Celý návod je v Nastavení → Jak to funguje.
  var INTRO_KEY = "vindobona_intro_seen";

  function introSeen() {
    try {
      return window.localStorage.getItem(INTRO_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  function renderIntro() {
    var area = document.getElementById("introArea");
    if (!area) return;
    if (introSeen() || vehicleCount() > 0) {
      area.innerHTML = "";
      return;
    }
    area.innerHTML =
      '<div class="intro">' +
      '<h2 class="intro-title">' + t("Jak se hraje") + "</h2>" +
      '<ol class="intro-steps">' +
      "<li>" + t("Vyber si výlet. Nejbližší je hned pod tímhle.") + "</li>" +
      "<li>" + t("Na místě, když je otevřeno nebo vlak jede, chyť mašinku, kterou vidíš.") + "</li>" +
      "<li>" + t("Každá mašinka je jedna známka v albu. Hvězdičky říkají, jak je vzácná.") + "</li>" +
      "</ol>" +
      '<button type="button" class="btn-plain intro-ok" id="introOk">' + t("Rozumím") + "</button>" +
      "</div>";
    document.getElementById("introOk").addEventListener("click", function () {
      try {
        window.localStorage.setItem(INTRO_KEY, "1");
      } catch (e) {}
      area.innerHTML = "";
    });
  }

  // ---------- Album ----------

  var ALBUM_KINDS = [
    { kind: "steam", label: t("Parní lokomotivy") },
    { kind: "diesel", label: t("Motorové lokomotivy") },
    { kind: "railcar", label: t("Motoráky") },
    { kind: "electric", label: t("Elektrické lokomotivy") },
    { kind: "other", label: t("Další stroje") },
  ];
  var ALBUM_KIND_SET = { steam: 1, diesel: 1, railcar: 1, electric: 1 };
  var albumOpen = {}; // které sbalené části alba má dítě otevřené

  function renderCollection() {
    var area = document.getElementById("collectionArea");
    area.innerHTML = "";
    var counts = { common: [0, 0], rare: [0, 0], legendary: [0, 0] };
    var inAlbum = V.albumOrder(albumVehicles());
    inAlbum.forEach(function (v) {
      var c = counts[vehicleRarity(v)];
      c[1]++;
      if (caught[V.key(v)]) c[0]++;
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
    var sc = V.seriesCount(caught, inAlbum);
    area.appendChild(
      el("p", "series-line", t("Různé řady (typy) mašinek: {n} z {total}", { n: sc.got, total: sc.total }))
    );
    if (!vehicleCount()) {
      area.appendChild(el("p", "empty", t("Album je zatím prázdné. První mašinka čeká na tvůj výlet!")));
    }
    renderHunterCard(area);
    renderBadgeStrip(area);
    renderMomentStrip(area);
    area.appendChild(el("h3", "small-title", t("Známky")));
    // Album po druzích (parní, motorové, motoráky, elektrické). Chycené
    // známky jsou vidět hned, prázdná políčka jsou sbalená, ať album
    // není 137 prázdných okének pod sebou. Druh s nejvíc úlovky nahoře,
    // uvnitř druhu podle řady (V.albumOrder).
    var groups = ALBUM_KINDS.map(function (g) {
      var list = inAlbum.filter(function (v) {
        return g.kind === "other" ? !ALBUM_KIND_SET[v.kind] : v.kind === g.kind;
      });
      var got = list.filter(function (v) {
        return caught[V.key(v)];
      });
      return { g: g, list: list, got: got.length };
    }).filter(function (x) {
      return x.list.length;
    });
    groups.sort(function (a, b) {
      return b.got - a.got;
    });
    groups.forEach(function (x) {
      var sec = el("section", "album-group");
      sec.appendChild(
        el(
          "h4",
          "ag-head",
          '<span class="ag-name">' + x.g.label + '</span><span class="ag-n">' + x.got + "<small>/" + x.list.length + "</small></span>"
        )
      );
      sec.appendChild(el("div", "ag-bar", '<span style="width:' + Math.round((100 * x.got) / x.list.length) + '%"></span>'));
      var grid = el("div", "album");
      var slots = el("div", "album");
      x.list.forEach(function (v, i) {
        var k = V.key(v);
        var r = vehicleRarity(v);
        var card;
        if (caught[k]) {
          card = el(
            "div",
            "stamp r-" + r,
            '<div class="stamp-inner">' +
              '<div class="stamp-pic" data-photo="' +
              v.id +
              '">' +
              vArtHTML(v) +
              "</div>" +
              '<div class="stamp-name">' +
              (v.nickname || v.number) +
              "</div>" +
              (v.nickname ? '<div class="stamp-num">' + v.number + "</div>" : "") +
              starsHTML(r) +
              "</div>"
          );
        } else {
          card = el(
            "div",
            "slot",
            '<span class="slot-no">' + (i + 1) + "</span>" + '<div class="slot-art">' + Pictures.svg(v) + "</div>" + '<div class="slot-name">' + v.number + "</div>"
          );
          card.setAttribute("aria-label", t("Prázdné místo číslo {n}, {name}", { n: i + 1, name: V.label(v) }));
        }
        bindActivate(card, function () {
          openVehicle(v.id);
        });
        (caught[k] ? grid : slots).appendChild(card);
      });
      if (x.got) sec.appendChild(grid);
      var empty = x.list.length - x.got;
      if (empty) {
        var det = el("details", "ag-empty");
        if (albumOpen[x.g.kind]) det.open = true;
        det.appendChild(el("summary", "", t("Prázdná políčka ({n})", { n: empty })));
        det.appendChild(slots);
        det.addEventListener("toggle", function () {
          albumOpen[x.g.kind] = det.open;
        });
        sec.appendChild(det);
      }
      area.appendChild(sec);
      grid.querySelectorAll("[data-photo]").forEach(function (box) {
        showPhotoIn(box, photoKeysFor(VEH_BY_ID[box.getAttribute("data-photo")]));
      });
    });

    // Razítka navštívených míst (sem patří i úlovky ze starší verze appky).
    var visited = ALL_LOCATIONS.filter(function (l) {
      return caught[l.id];
    });
    var placesTotal =
      LOCATIONS.length +
      visited.filter(function (l) {
        return l.retired;
      }).length;
    renderDiary(area);
    if (vehicleCount() || visited.length) {
      var pb = el("button", "btn-plain print-btn", t("Vytisknout album"));
      pb.type = "button";
      pb.addEventListener("click", printAlbum);
      area.appendChild(pb);
      area.appendChild(el("p", "catch-help left", t("Vytiskne známky a deník výletů na papír, nebo je uloží jako PDF.")));
    }
    area.appendChild(el("h3", "small-title", t("Navštívená místa") + ' <small class="muted">' + t("{n} z {total}", { n: visited.length, total: placesTotal }) + "</small>"));
    if (!visited.length) {
      area.appendChild(el("p", "catch-help left", t("Na každém místě si můžeš orazítkovat návštěvu.")));
      return;
    }
    var pgrid = el("div", "album places");
    visited.forEach(function (loc) {
      var card = el(
        "div",
        "stamp place-stamp-card",
        '<div class="stamp-inner"><div class="stamp-pic" data-place-photo="' +
          loc.id +
          '">' +
          artHTML(loc) +
          '</div><div class="stamp-name">' +
          loc.name +
          '</div><div class="stamp-num">' +
          dateText(caught[loc.id]) +
          "</div></div>"
      );
      bindActivate(card, function () {
        openSheet(loc.id);
      });
      pgrid.appendChild(card);
    });
    area.appendChild(pgrid);
    pgrid.querySelectorAll("[data-place-photo]").forEach(function (box) {
      showPhotoIn(box, [box.getAttribute("data-place-photo")]);
    });
  }

  // ---------- Deník výletů ----------
  // Úlovky po dnech: datum, místa a kreslené mašinky chycené ten den.
  // Nic se neukládá navíc, plyne z dat úlovků (V.diary).

  var DIARY_SHOW = 5; // kolik výletů je vidět hned, zbytek po rozbalení

  function diaryEntries() {
    return V.diary(
      caught,
      VEHICLES,
      ALL_LOCATIONS.map(function (l) {
        return l.id;
      })
    );
  }

  function dayText(day) {
    var p = day.split("-");
    var s = new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(I.locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function diaryEntryHTML(e) {
    var places = e.places
      .map(function (id) {
        var l = LOC_BY_ID[id];
        return l ? '<span class="trip-place" data-loc="' + l.id + '">' + l.name + "</span>" : "";
      })
      .join(", ");
    var vs = e.vehicles
      .map(function (id) {
        var v = VEH_BY_ID[id];
        return (
          '<div class="trip-v" data-vehicle="' +
          v.id +
          '"><div class="trip-pic" aria-hidden="true">' +
          Pictures.svg(v) +
          '</div><div class="trip-num">' +
          (v.nickname || v.number) +
          "</div></div>"
        );
      })
      .join("");
    return (
      '<div class="trip-date">' +
      dayText(e.day) +
      "</div>" +
      (places ? '<div class="trip-places">' + places + "</div>" : "") +
      (vs ? '<div class="trip-vs">' + vs + "</div>" : "") +
      '<div class="trip-sum">' +
      (e.vehicles.length ? tn(e.vehicles.length, "{n} nová mašinka", "{n} nové mašinky", "{n} nových mašinek") : t("Razítko místa")) +
      "</div>"
    );
  }

  function renderDiary(area) {
    var entries = diaryEntries();
    if (!entries.length) return;
    area.appendChild(el("h3", "small-title", t("Deník výletů") + ' <small class="muted">' + tn(entries.length, "{n} výlet", "{n} výlety", "{n} výletů") + "</small>"));
    var list = el("div", "trips");
    function fill(n) {
      list.innerHTML = "";
      entries.slice(0, n).forEach(function (e) {
        list.appendChild(el("div", "trip", diaryEntryHTML(e)));
      });
      list.querySelectorAll("[data-vehicle]").forEach(function (b) {
        bindActivate(b, function () {
          openVehicle(b.getAttribute("data-vehicle"));
        });
      });
      list.querySelectorAll("[data-loc]").forEach(function (b) {
        bindActivate(b, function () {
          openSheet(b.getAttribute("data-loc"));
        });
      });
    }
    fill(DIARY_SHOW);
    area.appendChild(list);
    if (entries.length > DIARY_SHOW) {
      var more = el("button", "btn-plain", t("Ukázat všechny výlety"));
      more.type = "button";
      more.addEventListener("click", function () {
        fill(entries.length);
        more.remove();
      });
      area.appendChild(more);
    }
  }

  // ---------- Tisk alba ----------
  // Papírové album: známky (s fotkou, když je) a deník výletů. Rodič ho
  // vytiskne nebo uloží jako PDF přes tiskový dialog prohlížeče.

  function printAlbum() {
    var box = document.getElementById("printArea");
    if (!box) {
      box = document.createElement("div");
      box.id = "printArea";
      document.body.appendChild(box);
    }
    box.className = "";
    var got = VEHICLES.filter(function (v) {
      return caught[V.key(v)];
    });
    got.sort(function (a, b) {
      return caught[V.key(a)] < caught[V.key(b)] ? -1 : 1;
    });
    var inAlbum = albumVehicles();
    var sc = V.seriesCount(caught, inAlbum);
    var html =
      '<div class="pa-head"><div class="pa-title">' +
      t("Moje album") +
      '</div><div class="pa-sub">' +
      t("Lovci mašinek") +
      " · " +
      new Date().toLocaleDateString(I.locale()) +
      '</div><div class="pa-count">' +
      t("{n} z {total}", { n: got.length, total: inAlbum.length }) +
      " · " +
      t("Různé řady (typy) mašinek: {n} z {total}", { n: sc.got, total: sc.total }) +
      "</div></div>" +
      '<div class="pa-grid">' +
      got
        .map(function (v) {
          return (
            '<div class="pa-stamp"><div class="pa-pic" data-print-photo="' +
            v.id +
            '">' +
            Pictures.svg(v) +
            '</div><div class="pa-name">' +
            (v.nickname || v.number) +
            "</div>" +
            (v.nickname ? '<div class="pa-num">' + v.number + "</div>" : "") +
            '<div class="pa-date">' +
            dateText(caught[V.key(v)]) +
            "</div></div>"
          );
        })
        .join("") +
      "</div>";
    var entries = diaryEntries();
    if (entries.length) {
      html +=
        '<div class="pa-diary"><div class="pa-title small">' +
        t("Deník výletů") +
        "</div>" +
        entries
          .map(function (e) {
            return (
              '<div class="pa-trip"><strong>' +
              dayText(e.day) +
              "</strong>" +
              (e.places.length
                ? " · " +
                  e.places
                    .map(function (id) {
                      return LOC_BY_ID[id] ? LOC_BY_ID[id].name : "";
                    })
                    .join(", ")
                : "") +
              (e.vehicles.length
                ? "<br>" +
                  e.vehicles
                    .map(function (id) {
                      return V.label(VEH_BY_ID[id]);
                    })
                    .join(", ")
                : "") +
              "</div>"
            );
          })
          .join("") +
        "</div>";
    }
    box.innerHTML = html;
    // Fotky úlovků nahradí kresby; tisk počká, až se načtou.
    var waits = [];
    box.querySelectorAll("[data-print-photo]").forEach(function (pic) {
      var keys = photoKeysFor(VEH_BY_ID[pic.getAttribute("data-print-photo")]);
      if (!window.LM_PHOTOS || !keys.length) return;
      waits.push(
        (function tryKey(i) {
          if (i >= keys.length) return Promise.resolve();
          return window.LM_PHOTOS.url(keys[i]).then(function (u) {
            if (!u) return tryKey(i + 1);
            return new Promise(function (res) {
              var img = new Image();
              img.onload = img.onerror = res;
              img.className = "pa-photo";
              img.alt = "";
              img.src = u;
              pic.innerHTML = "";
              pic.appendChild(img);
            });
          });
        })(0).catch(function () {})
      );
    });
    Promise.all(waits).then(function () {
      window.print();
    });
  }

  // ---------- Průkaz lovce a diplomy ----------
  // Hodnost plyne z alba (js/levels.js). Jméno na průkaz si dítě napíše
  // samo. Je v telefonu (localStorage) a s přihlášeným účtem i v účtu
  // (albums/{uid}.name, js/cloud.js), aby se neztratilo s telefonem.

  var NAME_KEY = "vindobona_hunter_name";
  var NAME_MAX = 30;

  function hunterName() {
    if (onLoan()) return Loan.name();
    try {
      return (window.localStorage.getItem(NAME_KEY) || "").slice(0, NAME_MAX);
    } catch (e) {
      return "";
    }
  }

  // fromCloud = jméno přišlo z účtu (js/cloud.js), neposílat ho zpátky.
  function setHunterName(v, fromCloud) {
    v = (v || "").replace(/\s+/g, " ").slice(0, NAME_MAX);
    var before = hunterName();
    try {
      if (v.trim()) window.localStorage.setItem(NAME_KEY, v);
      else window.localStorage.removeItem(NAME_KEY);
    } catch (e) {}
    if (!fromCloud) emitAlbum("name", { name: v.trim() });
    else if (hunterName() !== before) {
      // Přepsat průkaz a políčko, jen když do něj dítě zrovna nepíše.
      var input = document.querySelector(".hname input");
      if (!input || document.activeElement !== input) renderCollection();
    }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Mašinky chycené do daného okamžiku, od nejstarší.
  function vehiclesCaughtBy(until) {
    return VEHICLES.filter(function (v) {
      var at = caught[V.key(v)];
      return at && (!until || at <= until);
    }).sort(function (a, b) {
      return caught[V.key(a)] < caught[V.key(b)] ? -1 : 1;
    });
  }

  // Obrázek na průkaz: první chycená mašinka, jinak Papoušek (nebo první v datech).
  function cardVehicle() {
    var got = vehiclesCaughtBy(null);
    return got[0] || VEH_BY_ID["477-043"] || VEHICLES[0];
  }

  // Kulaté razítko hodnosti: nahoře „Lovci mašinek“, dole stupeň, uprostřed hodnost.
  var stampSeq = 0;
  function rankStampSVG(idx, title) {
    var id = "rk" + ++stampSeq;
    var words = title.split(" ");
    var lines = words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [title];
    var mid = lines
      .map(function (l, i) {
        var y = lines.length > 1 ? 58 + i * 15 : 65;
        return '<text x="60" y="' + y + '" text-anchor="middle" class="rk-mid">' + esc(l) + "</text>";
      })
      .join("");
    return (
      '<svg class="rank-stamp" viewBox="0 0 120 120" aria-hidden="true">' +
      '<defs><path id="' + id + 't" d="M 18 60 A 42 42 0 0 1 102 60"/><path id="' + id + 'b" d="M 16 60 A 44 44 0 0 0 104 60"/></defs>' +
      '<circle cx="60" cy="60" r="56" class="rk-ring"/><circle cx="60" cy="60" r="34" class="rk-ring thin"/>' +
      '<text class="rk-arc"><textPath href="#' + id + 't" startOffset="50%" text-anchor="middle">' + esc(t("Lovci mašinek").toUpperCase()) + "</textPath></text>" +
      '<text class="rk-arc"><textPath href="#' + id + 'b" startOffset="50%" text-anchor="middle">' + esc(t("Stupeň {n}", { n: idx }).toUpperCase()) + "</textPath></text>" +
      mid +
      "</svg>"
    );
  }

  // Přední strana průkazu (v appce i v tisku).
  function hunterCardHTML(st, name) {
    var v = cardVehicle();
    var places = placeCount();
    return (
      '<div class="hcard">' +
      '<div class="hcard-head"><span>' + t("Průkaz Lovce mašinek") + "</span>" +
      (st.since ? '<span class="hcard-no">' + t("č.") + " " + Levels.cardNo(st.since) + "</span>" : "") +
      "</div>" +
      '<div class="hcard-body">' +
      '<div class="hcard-pic">' + Pictures.svg(v) + "</div>" +
      '<div class="hcard-fields">' +
      '<div class="hf"><span class="hf-l">' + t("Jméno") + '</span><span class="hf-v hf-name">' + (name ? esc(name) : "&nbsp;") + "</span></div>" +
      '<div class="hf"><span class="hf-l">' + t("Hodnost") + '</span><span class="hf-v">' + esc(st.title) + "</span></div>" +
      '<div class="hf"><span class="hf-l">' + t("V albu") + '</span><span class="hf-v">' +
      tn(vehicleCount(), "{n} mašinka", "{n} mašinky", "{n} mašinek") +
      (places ? " · " + tn(places, "{n} místo", "{n} místa", "{n} míst") : "") +
      "</span></div>" +
      (st.since ? '<div class="hf"><span class="hf-l">' + t("Lovcem od") + '</span><span class="hf-v">' + dateText(st.since) + "</span></div>" : "") +
      "</div>" +
      (st.index > 0 ? '<div class="hcard-stamp">' + rankStampSVG(st.index, st.title) + "</div>" : "") +
      "</div></div>"
    );
  }

  function renderNameInput(area, cardBox) {
    var label = el("label", "hname", '<span class="hname-l">' + t("Jméno na průkazu a diplomu") + "</span>");
    var input = document.createElement("input");
    input.type = "text";
    input.maxLength = NAME_MAX;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = t("Napiš své jméno");
    input.value = hunterName();
    input.addEventListener("input", function () {
      setHunterName(input.value);
      var n = cardBox.querySelector(".hf-name");
      if (n) n.innerHTML = hunterName() ? esc(hunterName()) : "&nbsp;";
    });
    label.appendChild(input);
    area.appendChild(label);
    area.appendChild(el("p", "catch-help left", t("Stačí křestní jméno nebo přezdívka. S přihlášeným účtem se jméno uloží i do účtu, jinak zůstane jen v tomhle telefonu.")));
  }

  function renderHunterCard(area) {
    var st = Levels.status(caught, LOC_BY_ID);
    area.appendChild(el("h3", "small-title", t("Průkaz lovce")));
    var cardBox = el("div", "hcard-wrap", hunterCardHTML(st, hunterName()));
    area.appendChild(cardBox);

    // V půjčeném albu jméno nastavuje jen ten, komu patří.
    if (!onLoan()) renderNameInput(area, cardBox);

    var pb = el("button", "btn-plain", t("Vytisknout průkaz"));
    pb.type = "button";
    pb.addEventListener("click", printHunterCard);
    area.appendChild(pb);

    // Diplom za každou získanou hodnost. Další hodnosti se dopředu
    // neukazují: odměna má být překvapení, ne úkol (slíbená odměna
    // dětem bere radost ze sbírání).
    var got = st.levels.slice(1).filter(function (l) {
      return l.reached;
    });
    if (!got.length) return;
    var list = el("div", "diplomas");
    got.forEach(function (l) {
      var row = el(
        "button",
        "diploma dl-got",
        rankStampSVG(l.index, l.title) +
          '<span class="dl-text"><span class="dl-title">' + esc(l.title) + '</span><span class="dl-sub">' +
          t("Diplom · {date}", { date: dateText(l.reached) }) +
          '</span></span><span class="dl-act">' + t("Vytisknout") + "</span>"
      );
      row.type = "button";
      row.setAttribute("aria-label", t("Vytisknout diplom: {title}", { title: l.title }));
      row.addEventListener("click", function () {
        printDiploma(l.index);
      });
      list.appendChild(row);
    });
    area.appendChild(el("h3", "small-title", t("Diplomy")));
    area.appendChild(list);
  }

  function printBox(cls, html) {
    var box = document.getElementById("printArea");
    if (!box) {
      box = document.createElement("div");
      box.id = "printArea";
      document.body.appendChild(box);
    }
    box.className = cls || "";
    box.innerHTML = html;
    window.setTimeout(function () {
      window.print();
    }, 50);
  }

  // Průkaz ve skutečné velikosti platební karty: přední a zadní strana
  // vedle sebe, přeložit podél čárkované čáry a vystřihnout.
  function printHunterCard() {
    var st = Levels.status(caught, LOC_BY_ID);
    var back =
      '<div class="hcard back"><div class="hcard-head"><span>' + t("Hodnosti") + "</span></div><ol class=\"hb-list\">" +
      st.levels
        .slice(1)
        .map(function (l) {
          return (
            // Další hodnosti jen jako prázdné řádky: co přijde, je překvapení.
            (l.reached
              ? '<li class="on"><span class="hb-box">✓</span>' + esc(l.title) + '<span class="hb-date">' + dateText(l.reached) + "</span></li>"
              : '<li><span class="hb-box"></span><span class="hb-blank"></span></li>')
          );
        })
        .join("") +
      "</ol></div>";
    printBox(
      "pa-card",
      '<p class="pc-help">' + t("Vystřihni podél plné čáry a přelož podél čárkované.") + "</p>" +
        '<div class="pc-pair">' + hunterCardHTML(st, hunterName()) + back + "</div>"
    );
  }

  function printDiploma(idx) {
    var st = Levels.status(caught, LOC_BY_ID);
    var l = st.levels[idx];
    if (!l || !l.reached) return;
    var name = hunterName();
    var vs = vehiclesCaughtBy(l.reached).slice(0, 8);
    printBox(
      "pa-diploma",
      '<div class="dp"><div class="dp-in">' +
        '<div class="dp-top">' + t("Lovci mašinek") + "</div>" +
        '<div class="dp-title">' + t("Diplom") + "</div>" +
        '<div class="dp-line">' + t("Tento diplom získává") + "</div>" +
        '<div class="dp-name' + (name ? "" : " empty") + '">' + (name ? esc(name) : "&nbsp;") + "</div>" +
        '<div class="dp-line">' + tn(l.at, "za {n} úlovek v albu Lovců mašinek hodnost", "za {n} úlovky v albu Lovců mašinek hodnost", "za {n} úlovků v albu Lovců mašinek hodnost") + "</div>" +
        '<div class="dp-rank">' + esc(l.title) + "</div>" +
        '<div class="dp-stamp">' + rankStampSVG(l.index, l.title) + "</div>" +
        (vs.length
          ? '<div class="dp-vs">' +
            vs
              .map(function (v) {
                return '<div class="dp-v"><div class="dp-pic">' + Pictures.svg(v) + '</div><div class="dp-num">' + esc(v.nickname || v.number) + "</div></div>";
              })
              .join("") +
            "</div>"
          : "") +
        '<div class="dp-foot"><div><span class="dp-sig">' + dateText(l.reached) + "</span>" + t("Datum") + '</div><div><span class="dp-sig">&nbsp;</span>' +
        t("Podpis parťáka z výletů") +
        "</div></div>" +
        "</div></div>"
    );
  }

  function playLevelFx(idx) {
    var fx = document.getElementById("badgeFx");
    var title = Levels.status(caught, LOC_BY_ID).levels[idx].title;
    if (fx) {
      fx.innerHTML =
        '<div class="badge-fx-card"><div class="level-fx-stamp">' + rankStampSVG(idx, title) + "</div>" +
        '<div class="badge-fx-title">' + t("Nová hodnost!") + "</div>" +
        '<div class="badge-fx-name">' + esc(title) + "</div></div>";
      fx.classList.remove("play");
      void fx.offsetWidth;
      fx.classList.add("play");
    }
    if (navigator.vibrate) navigator.vibrate([60, 60, 160]);
    showToast(t("Nová hodnost: {title}! Diplom najdeš v albu.", { title: title }));
  }

  // Fotka známky: vlastní, nebo (u známky převedené ze starší verze) fotka
  // místa, kde byla chycena ve stejnou chvíli.
  function photoKeysFor(v) {
    if (!v) return [];
    var k = V.key(v);
    var keys = [k];
    (v.places || []).forEach(function (id) {
      if (caught[id] && caught[id] === caught[k]) keys.push(id);
    });
    return keys;
  }

  // Když k úlovku existuje fotka, nahradí kreslenou mašinku.
  function showPhotoIn(box, keys) {
    if (!box || !window.LM_PHOTOS || !keys || !keys.length) return;
    window.LM_PHOTOS.url(keys[0]).then(function (u) {
      if (!u) return showPhotoIn(box, keys.slice(1));
      if (!box.isConnected) return;
      box.innerHTML = '<img class="catch-photo" alt="' + t("Moje fotka") + '" src="' + u + '">';
      box.classList.add("has-photo");
    });
  }

  // ---------- Sady a odznaky ----------
  // Odznak = kulatá medaile s obrázkem mašinky. Kolem dokola tečky, jedna
  // za každou mašinku v sadě, takže i dítě, které nečte, vidí, kolik mu
  // chybí. Hotový odznak dostane barvu a stužky.

  var BADGE_STRIP = 6; // kolik odznaků je vidět rovnou v albu
  var STAR_ART =
    '<svg viewBox="0 0 20 20" class="badge-star"><path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/></svg>';

  function setProgress(set) {
    return Sets.progress(set, caught, VEHICLES, LOC_BY_ID);
  }

  function setById(id) {
    var sets = allSets();
    for (var i = 0; i < sets.length; i++) if (sets[i].id === id) return sets[i];
    return null;
  }

  // Hvězdička nahoře je „startovní razítko“: každá sada ho má hned od
  // začátku, takže dítě nezačíná od prázdné kartičky (endowed progress,
  // Nunes a Drèze 2006). Počet mašinek pod medailí zůstává poctivý.
  function startStarSVG(x, y, r) {
    var pts = [];
    for (var k = 0; k < 10; k++) {
      var rr = k % 2 ? r * 0.45 : r;
      var a = -Math.PI / 2 + (Math.PI * k) / 5;
      pts.push((x + rr * Math.cos(a)).toFixed(1) + "," + (y + rr * Math.sin(a)).toFixed(1));
    }
    return '<polygon class="pip start" points="' + pts.join(" ") + '"/>';
  }

  function badgeRingSVG(p) {
    var cx = 50,
      cy = 50,
      out = "",
      slots = p.goal + 1; // + startovní hvězdička
    if (p.goal <= 14) {
      // hvězdička za start a jedna tečka za každou mašinku
      var r = p.goal > 10 ? 3.4 : 4.4;
      for (var i = 1; i < slots; i++) {
        var a = -Math.PI / 2 + (2 * Math.PI * i) / slots;
        var x = (cx + 42 * Math.cos(a)).toFixed(1);
        var y = (cy + 42 * Math.sin(a)).toFixed(1);
        out += '<circle class="pip' + (i <= p.got ? " on" : "") + '" cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
      }
      out += startStarSVG(cx, cy - 42, r * 1.5);
    } else {
      // velké sady: plný oblouk, kousek už vybarvený za start
      var len = 2 * Math.PI * 42;
      var on = (len * (p.got + 1)) / slots;
      out +=
        '<circle class="arc-bg" cx="50" cy="50" r="42"/>' +
        '<circle class="arc-on" cx="50" cy="50" r="42" stroke-dasharray="' + on.toFixed(1) + " " + len.toFixed(1) + '" transform="rotate(-90 50 50)"/>' +
        startStarSVG(cx, cy - 42, 6);
    }
    return (
      '<svg viewBox="0 0 100 100" class="medal-ring">' +
      (p.done ? '<path class="ribbon" d="M30 70 20 99l12-6 8 9 6-24z"/><path class="ribbon" d="M70 70l10 29-12-6-8 9-6-24z"/>' : "") +
      '<circle class="band" cx="50" cy="50" r="48"/>' +
      out +
      '<circle class="disc" cx="50" cy="50" r="35"/>' +
      "</svg>"
    );
  }

  function badgeFaceHTML(set) {
    if (set.icon.vehicle && VEH_BY_ID[set.icon.vehicle]) return Pictures.svg(VEH_BY_ID[set.icon.vehicle]);
    if (set.icon.art === "museum") return ART.museum;
    return STAR_ART;
  }

  // Medaile sama (bez popisku); big = v detailu sady a v oslavě.
  function medalHTML(set, p, big) {
    return (
      '<div class="medal tone-' +
      set.tone +
      (p.done ? " done" : "") +
      (big ? " big" : "") +
      '" aria-hidden="true">' +
      badgeRingSVG(p) +
      '<div class="medal-face">' +
      badgeFaceHTML(set) +
      "</div>" +
      (set.tier || set.group === "trips" ? '<span class="medal-goal">' + set.goal + "</span>" : "") +
      "</div>"
    );
  }

  function badgeCardHTML(set, p) {
    return (
      '<div class="badge' +
      (p.done ? " done" : "") +
      '" data-set="' +
      set.id +
      '" role="button" tabindex="0" aria-label="' +
      t("Odznak {title}, {sub}: {n} z {total}", { title: set.title, sub: set.sub, n: p.got, total: p.goal }) +
      (p.done ? t(", hotovo") : "") +
      '">' +
      medalHTML(set, p) +
      '<div class="badge-count">' +
      p.got +
      "<small>/" +
      p.goal +
      "</small></div>" +
      '<div class="badge-name">' +
      set.title +
      "</div></div>"
    );
  }

  function bindBadges(container) {
    container.querySelectorAll("[data-set]").forEach(function (b) {
      bindActivate(b, function () {
        var fromAll = !!(active && active.type === "badges");
        sheetBack = null;
        showSheet({ type: "set", id: b.getAttribute("data-set"), fromAll: fromAll });
      });
    });
  }

  function renderBadgeStrip(area) {
    var sets = allSets();
    if (!sets.length) return;
    var rows = Sets.ordered(sets, caught, VEHICLES, LOC_BY_ID);
    var nDone = rows.filter(function (r) {
      return r.p.done;
    }).length;
    area.appendChild(el("h3", "small-title", t("Odznaky") + ' <small class="muted">' + t("{n} z {total}", { n: nDone, total: rows.length }) + "</small>"));
    var wrap = el(
      "div",
      "badges",
      rows
        .slice(0, BADGE_STRIP)
        .map(function (r) {
          return badgeCardHTML(r.set, r.p);
        })
        .join("")
    );
    area.appendChild(wrap);
    bindBadges(wrap);
    var more = el("button", "btn-plain", t("Všechny odznaky ({n})", { n: rows.length }));
    more.type = "button";
    more.addEventListener("click", function () {
      sheetBack = null;
      showSheet({ type: "badges" });
    });
    area.appendChild(more);
  }

  var GROUP_TITLE = {
    family: t("Rodiny mašinek"),
    kind: t("Druhy mašinek"),
    place: t("Celé místo"),
    trips: t("Výlety"),
    legend: t("Legendy"),
  };

  function allBadgesInnerHTML() {
    var html = '<h2 class="sheet-title" id="sheetTitle">' + t("Odznaky") + "</h2>" +
      '<p class="catch-help left">' + t("Za každou sadu dostaneš odznak. Hvězdička nahoře je za start, tu máš hned. Tečky ukazují, kolik mašinek už máš.") + "</p>";
    // Zážitky: jen ty získané, ostatní jsou překvapení.
    var got = M ? M.earned(caught) : [];
    if (got.length) html += '<h3 class="small-title">' + t("Zážitky") + '</h3><div class="badges">' + got.map(momentCardHTML).join("") + "</div>";
    // Ze stupňů jen hotové a nejbližší další: další kroky jsou překvapení.
    var vis = Sets.visible(allSets(), caught, VEHICLES, LOC_BY_ID).map(function (r) {
      return r.set;
    });
    ["family", "kind", "place", "trips", "legend"].forEach(function (g) {
      var list = vis.filter(function (s) {
        return s.group === g;
      });
      if (!list.length) return;
      html +=
        '<h3 class="small-title">' +
        GROUP_TITLE[g] +
        '</h3><div class="badges">' +
        list
          .map(function (s) {
            return badgeCardHTML(s, setProgress(s));
          })
          .join("") +
        "</div>";
    });
    return html;
  }

  function setInnerHTML(set) {
    var p = setProgress(set);
    var html =
      (active.fromAll ? '<button type="button" class="btn-back" id="sheetBackBtn">← ' + t("Všechny odznaky") + "</button>" : "") +
      '<div class="set-head-big">' +
      medalHTML(set, p, true) +
      '<h2 class="sheet-title" id="sheetTitle">' +
      set.title +
      sayBtnHTML() +
      "</h2>" +
      '<p class="set-sub">' +
      set.sub +
      "</p>" +
      '<div class="badge-count big">' +
      p.got +
      "<small>/" +
      p.goal +
      "</small></div>" +
      (p.done ? '<p class="set-done">' + t("Hotovo! Odznak je tvůj.") + "</p>" : "") +
      "</div>";
    if (set.members) {
      // Chycené napřed, ať je vidět, co už dítě má.
      var list = set.members
        .map(function (id) {
          return VEH_BY_ID[id];
        })
        .filter(Boolean);
      list.sort(function (a, b) {
        return (caught[V.key(b)] ? 1 : 0) - (caught[V.key(a)] ? 1 : 0);
      });
      if (set.goal < list.length) html += '<p class="catch-help left">' + t("Počítá se kterákoli z těchto mašinek.") + "</p>";
      html += vGridHTML(list, false);
    } else {
      var visited = Sets.placesVisited(caught, VEHICLES, LOC_BY_ID).map(function (id) {
        return LOC_BY_ID[id];
      });
      html += '<p class="catch-help left">' + t("Počítá se každé místo, kde máš razítko nebo kde bydlí chycená mašinka.") + "</p>";
      html += visited
        .map(function (l) {
          return '<div class="row" data-loc="' + l.id + '" role="button" tabindex="0">' + artHTML(l) + '<div class="row-main"><div class="row-name">' + listName(l.name) + "</div></div></div>";
        })
        .join("");
    }
    return html;
  }

  function renderSetSheet(content) {
    if (active.type === "badges") {
      content.innerHTML = '<div class="sheet-body set-sheet">' + allBadgesInnerHTML() + "</div>";
      bindBadges(content);
      bindMoments(content);
      return;
    }
    if (active.type === "moment") {
      var m = M && M.byId(active.id);
      if (!m) return;
      content.innerHTML = '<div class="sheet-body set-sheet">' + momentInnerHTML(m) + "</div>";
      var sayM = document.getElementById("sayBtn");
      if (sayM) sayM.addEventListener("click", speakActive);
      var backM = document.getElementById("sheetBackBtn");
      if (backM)
        backM.addEventListener("click", function () {
          showSheet({ type: "badges" });
        });
      return;
    }
    var set = setById(active.id);
    if (!set) return;
    content.innerHTML = '<div class="sheet-body set-sheet">' + setInnerHTML(set) + "</div>";
    var say = document.getElementById("sayBtn");
    if (say) say.addEventListener("click", speakActive);
    var back = document.getElementById("sheetBackBtn");
    if (back)
      back.addEventListener("click", function () {
        sheetBack = null;
        showSheet({ type: "badges" });
      });
    var here = active;
    content.querySelectorAll(".vrow").forEach(function (row) {
      bindActivate(row, function () {
        openVehicle(row.getAttribute("data-vid"), { type: "set", id: set.id, fromAll: here.fromAll, label: set.title });
      });
    });
    content.querySelectorAll("[data-loc]").forEach(function (row) {
      bindActivate(row, function () {
        openSheet(row.getAttribute("data-loc"));
      });
    });
  }

  // Oslava nového odznaku: velká medaile přes obrazovku, po razítku „Uloveno!“.
  function playBadgeFx(won) {
    var fx = document.getElementById("badgeFx");
    if (!fx || !won.length) return;
    var set = won[0];
    fx.innerHTML =
      '<div class="badge-fx-card">' +
      medalHTML(set, setProgress(set), true) +
      '<div class="badge-fx-title">' + t("Nový odznak!") + "</div>" +
      '<div class="badge-fx-name">' +
      set.title +
      "</div></div>";
    fx.classList.remove("play");
    void fx.offsetWidth;
    fx.classList.add("play");
    if (navigator.vibrate) navigator.vibrate([60, 60, 60, 60, 160]);
    showToast(
      t("Nový odznak: {list}", {
        list: won
          .map(function (s) {
            return s.title + " (" + s.sub + ")";
          })
          .join(", "),
      })
    );
  }

  // ---------- Zážitky (překvapivé odznaky, js/moments.js) ----------
  // Dítě je dopředu nevidí: v albu se ukáže jen ten, který už má.

  function momentMedalHTML(m, big) {
    return (
      '<div class="medal tone-moment done' + (big ? " big" : "") + '" aria-hidden="true">' +
      '<svg viewBox="0 0 100 100" class="medal-ring">' +
      '<path class="ribbon" d="M30 70 20 99l12-6 8 9 6-24z"/><path class="ribbon" d="M70 70l10 29-12-6-8 9-6-24z"/>' +
      '<circle class="band" cx="50" cy="50" r="48"/><circle class="disc" cx="50" cy="50" r="35"/></svg>' +
      '<div class="medal-face moment-face">' + (M.PICTS[m.pict] || "") + "</div></div>"
    );
  }

  function momentCardHTML(e) {
    return (
      '<div class="badge done moment" data-moment="' + e.m.id + '" role="button" tabindex="0" aria-label="' +
      esc(t("Odznak {title}: {sub}", { title: e.m.title, sub: e.m.sub })) + '">' +
      momentMedalHTML(e.m) +
      '<div class="badge-name">' + e.m.title + "</div></div>"
    );
  }

  function bindMoments(container) {
    container.querySelectorAll("[data-moment]").forEach(function (b) {
      bindActivate(b, function () {
        var fromAll = !!(active && active.type === "badges");
        sheetBack = null;
        showSheet({ type: "moment", id: b.getAttribute("data-moment"), fromAll: fromAll });
      });
    });
  }

  function renderMomentStrip(area) {
    if (!M) return;
    var got = M.earned(caught);
    if (!got.length) return;
    area.appendChild(el("h3", "small-title", t("Zážitky")));
    var wrap = el("div", "badges", got.map(momentCardHTML).join(""));
    area.appendChild(wrap);
    bindMoments(wrap);
  }

  function momentInnerHTML(m) {
    var at = caught[M.key(m.id)];
    return (
      (active.fromAll ? '<button type="button" class="btn-back" id="sheetBackBtn">← ' + t("Všechny odznaky") + "</button>" : "") +
      '<div class="set-head-big">' +
      momentMedalHTML(m, true) +
      '<h2 class="sheet-title" id="sheetTitle">' + m.title + sayBtnHTML() + "</h2>" +
      '<p class="set-sub">' + m.sub + "</p>" +
      (at ? '<p class="set-done">' + t("Získáno {date}", { date: dateText(at) }) + "</p>" : "") +
      "</div>"
    );
  }

  // Oslava zážitku: přijde jako překvapení, nikdo ho předem neslíbil.
  function playMomentFx(list) {
    var fx = document.getElementById("badgeFx");
    if (!fx || !list.length) return;
    fx.innerHTML =
      '<div class="badge-fx-card">' +
      momentMedalHTML(list[0], true) +
      '<div class="badge-fx-title">' + t("Překvapení!") + "</div>" +
      '<div class="badge-fx-name">' +
      list
        .map(function (m) {
          return m.title;
        })
        .join(", ") +
      "</div></div>";
    fx.classList.remove("play");
    void fx.offsetWidth;
    fx.classList.add("play");
    if (navigator.vibrate) navigator.vibrate([40, 50, 40, 50, 120]);
    showToast(
      t("Překvapení! Nový odznak: {list}", {
        list: list
          .map(function (m) {
            return m.title;
          })
          .join(", "),
      })
    );
  }

  // ---------- Hotovo po chycení ----------
  // Klidná obrazovka místo dalšího lovu: co je v albu, malý úkol na
  // mašinku (pro dítě a rodiče, nic se nehodnotí) a nepovinně kdo byl
  // s námi a jaké je počasí (z toho můžou přijít překvapivé odznaky).

  function doneVehicle(d) {
    return V.isVehicleKey(d.key) ? VEH_BY_ID[V.idFromKey(d.key)] : null;
  }

  function doneTask(d) {
    var v = doneVehicle(d);
    return v && M ? M.taskFor(v, Pictures.spots(v)) : null;
  }

  function pickChipsHTML(how, d) {
    return (
      '<div class="pick-row">' +
      M.picks(how)
        .map(function (m) {
          var on = !!d.picked[m.id];
          return (
            '<button type="button" class="pick' + (on ? " on" : "") + '" data-pick="' + m.id + '" aria-pressed="' + on + '">' +
            M.PICTS[m.pict] + "<span>" + m.label + "</span></button>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function doneInnerHTML(d) {
    var v = doneVehicle(d);
    var loc = v ? null : LOC_BY_ID[d.key];
    var task = doneTask(d);
    var art = v
      ? '<div class="sheet-art vpic kind-' + vehicleKind(v) + '" id="sheetArt">' + Pictures.svg(v, task && task.mark ? { mark: task.mark } : null) + "</div>"
      : loc
      ? '<div class="sheet-art kind-' + kindOf(loc) + (placeVehicle(loc) ? " vpic scene" : "") + '" id="sheetArt">' + placeArtSVG(loc) + "</div>"
      : "";
    var html =
      art +
      '<div class="sheet-body done-sheet">' +
      '<h2 class="sheet-title" id="sheetTitle">' + t("Hotovo!") + sayBtnHTML() + "</h2>" +
      '<p class="done-what">' + (v ? t("{name} je v albu.", { name: esc(v.nickname || v.number) }) : t("Razítko je v albu.")) + "</p>";
    if (task)
      html +=
        '<div class="task-card' + (d.taskDone ? " ok" : "") + '">' +
        '<div class="task-pict">' + M.PICTS[task.pict] + "</div>" +
        '<div class="task-main"><div class="task-label">' + t("Úkol na místě") + "</div>" +
        '<p class="task-text">' + task.text + "</p>" +
        (d.taskDone
          ? '<div class="task-ok">' + t("Šikovné!") + "</div>"
          : '<button type="button" class="btn-plain task-btn" id="taskDoneBtn">' + t("Splněno") + "</button>") +
        "</div></div>";
    html +=
      '<h3 class="small-title">' + t("Kdo dnes lovil s tebou?") + "</h3>" +
      pickChipsHTML("with", d) +
      '<h3 class="small-title">' + t("Jaké je počasí?") + "</h3>" +
      pickChipsHTML("weather", d) +
      '<p class="catch-help left">' + t("Nepovinné. Pro rodiče: uloží se jen případný odznak, ne kdo s kým byl.") + "</p>" +
      (d.offer ? saveOfferHTML() : "") +
      '<button type="button" class="btn-catch big done-btn" id="doneBtn">' + t("Hotovo, jdeme na výlet") + "</button>" +
      (d.back ? '<button type="button" class="btn-link" id="doneMoreBtn">' + t("Chytit tady další mašinku") + "</button>" : "") +
      "</div>";
    return html;
  }

  function saveOfferHTML() {
    return (
      '<div class="save-offer" id="saveOffer">' +
      "<p><strong>" + t("Pro rodiče: album je zatím jen v tomto prohlížeči.") + "</strong> " +
      (browserMayForget()
        ? t("Když appku týden neotevřete, může ho prohlížeč smazat. V účtu rodiče zůstane.")
        : t("V účtu rodiče přežije i ztrátu nebo výměnu telefonu.")) +
      "</p>" +
      '<button type="button" class="btn-plain" id="saveOfferYes">' + t("Uložit do účtu rodiče") + "</button>" +
      '<button type="button" class="btn-link" id="saveOfferNo">' + t("Teď ne") + "</button>" +
      "</div>"
    );
  }

  function bindDoneSheet(content, d) {
    var yes = document.getElementById("saveOfferYes");
    if (yes)
      yes.addEventListener("click", function () {
        closeSheet();
        // Až zavření okna vrátí svůj záznam v historii (popSheetState).
        window.setTimeout(function () {
          emitAlbum("account", {});
        }, 100);
      });
    var no = document.getElementById("saveOfferNo");
    if (no)
      no.addEventListener("click", function () {
        d.offer = false;
        document.getElementById("saveOffer").remove();
        document.getElementById("doneBtn").focus();
      });
    var tb = document.getElementById("taskDoneBtn");
    if (tb)
      tb.addEventListener("click", function () {
        d.taskDone = true;
        if (navigator.vibrate) navigator.vibrate(40);
        renderSheet();
      });
    content.querySelectorAll("[data-pick]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-pick");
        d.picked[id] = !d.picked[id];
        b.classList.toggle("on", d.picked[id]);
        b.setAttribute("aria-pressed", String(d.picked[id]));
        var m = M.byId(id);
        if (d.picked[id] && m && !caught[M.key(id)]) {
          addMoments([m], new Date().toISOString());
          renderCollection();
          playFxQueue([
            function () {
              playMomentFx([m]);
            },
          ]);
        }
      });
    });
    document.getElementById("doneBtn").addEventListener("click", function () {
      closeSheet();
      showToast(t("Hezký výlet!"));
    });
    var more = document.getElementById("doneMoreBtn");
    if (more)
      more.addEventListener("click", function () {
        showSheet(d.back);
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
    return '<a class="src" href="' + href + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">' + t("zdroj") + "</a>";
  }

  // ---------- Calendar (timetable style) ----------

  function timetableRowHTML(e, title, place) {
    var d = new Date(e.date + "T00:00:00");
    return (
      '<div class="tt-date"><span class="tt-d">' +
      d.getDate() +
      ".</span><span class=\"tt-w\">" +
      I.weekdayShort(d.getDay()) +
      "</span></div>" +
      '<div class="tt-main"><div class="tt-title">' +
      title +
      '</div><div class="tt-place">' +
      place +
      "</div></div>"
    );
  }

  // „Naposledy aktualizováno 24. 12. 2026, …“ pod nadpisem jízdního řádu.
  function renderCalendarUpdated() {
    var u = S.updateInfo(UPDATED, now());
    var box = document.getElementById("calendarUpdated");
    box.hidden = !u;
    if (!u) return;
    var day = function (x) {
      return I.dm(x.getDate(), x.getMonth()) + " " + x.getFullYear();
    };
    box.textContent = u.next
      ? t("Naposledy aktualizováno {last}, další aktualizace {next}", { last: day(u.last), next: day(u.next) })
      : t("Naposledy aktualizováno {last}", { last: day(u.last) });
  }

  // Měsíce jsou sbalovací. Otevřený je na začátku jen nejbližší měsíc;
  // co si člověk otevře nebo zavře, platí do zavření appky.
  var monthOpen = {};

  function renderCalendar() {
    renderCalendarUpdated();
    var area = document.getElementById("calendarArea");
    var events = upcomingEvents();
    area.innerHTML = "";
    if (!events.length) {
      area.innerHTML =
        '<p class="empty">' + t("Teď nemáme potvrzené žádné jízdy. Muzea ale fungují celý rok, podívej se do záložky Lovit.") + "</p>";
      return;
    }
    var monthOf = function (d) {
      return d.getFullYear() * 12 + d.getMonth();
    };
    var perMonth = {};
    events.forEach(function (e) {
      var mk = monthOf(new Date(e.date + "T00:00:00"));
      perMonth[mk] = (perMonth[mk] || 0) + 1;
    });
    // Akce na víc dní mohla začít už minulý měsíc, proto i všechno do dneška.
    var openUntil = Math.max(monthOf(new Date(events[0].date + "T00:00:00")), monthOf(now()));
    var lastMonth = null,
      board = null;
    events.forEach(function (e) {
      var d = new Date(e.date + "T00:00:00");
      var mk = monthOf(d);
      if (mk !== lastMonth) {
        board = el("details", "timetable tt-month");
        board.open = mk in monthOpen ? monthOpen[mk] : mk <= openUntil;
        board.addEventListener("toggle", function () {
          monthOpen[mk] = this.open;
        });
        board.appendChild(
          el(
            "summary",
            "tt-head",
            '<span class="tt-month-name">' + I.month(d.getMonth()) + " " + d.getFullYear() + "</span>" +
              '<span class="tt-count">' + tn(perMonth[mk], "{n} akce", "{n} akce", "{n} akcí") + "</span>"
          )
        );
        area.appendChild(board);
        lastMonth = mk;
      }
      var loc = locationById(e.locationId);
      var vs = V.forEvent(e, VEH_BY_ID);
      var place = (loc ? listName(loc.name) : "") + (loc && e.place && S.isElsewhere(loc, e) ? " · " + esc(e.place) : "") + (vs.length ? " · " + t("jede {list}", { list: vs.map(V.label).join(", ") }) : "") + (!loc && sourceLinkHTML(e) ? " · " + sourceLinkHTML(e) : "");
      var row = el("div", "tt-row", timetableRowHTML(e, I.d("events", e, "title") || (loc ? loc.name : ""), place));
      if (loc)
        bindActivate(row, function () {
          openSheet(loc.id);
        });
      board.appendChild(row);
    });
  }

  // ---------- Detail sheet ----------

  // Kde se dá právě teď chytat: místa, u kterých dítě stojí (do 300 m)
  // a kde je otevřeno nebo jede akce. { loc, wins }
  var readyMemo = { k: null, v: [] };
  function readyContexts() {
    var t = now();
    var k = Math.floor(t.getTime() / 30000) + "|" + (userPos ? userPos.lat + "," + userPos.lon : "");
    if (readyMemo.k === k) return readyMemo.v;
    var out = [];
    if (userPos) {
      LOCATIONS.forEach(function (loc) {
        var wins = S.openNow(loc, EVENTS, t).filter(function (w) {
          return nearAny(w.places);
        });
        if (wins.length) out.push({ loc: loc, wins: wins });
      });
    }
    readyMemo = { k: k, v: out };
    return out;
  }

  function canCatchVehicle() {
    return readyContexts().length > 0;
  }

  // Lokomotivy ohlášené na dnešní akce daného místa.
  function todaysEventVehicles(loc) {
    var today = todayISO();
    var seen = {};
    var out = [];
    EVENTS.forEach(function (e) {
      if (e.locationId !== loc.id || today < e.date || today > (e.endDate || e.date)) return;
      V.forEvent(e, VEH_BY_ID).forEach(function (v) {
        if (!seen[v.id]) {
          seen[v.id] = true;
          out.push(v);
        }
      });
    });
    return out;
  }

  function upcomingEventsWithVehicle(v) {
    return upcomingEvents().filter(function (e) {
      return (e.vehicles || []).indexOf(v.id) >= 0;
    });
  }

  function vehicleDistanceKm(v) {
    var best = null;
    (v.places || []).forEach(function (id) {
      var l = LOC_BY_ID[id];
      var d = l ? distanceKm(l) : null;
      if (d != null && (best == null || d < best)) best = d;
    });
    return best;
  }

  function vRowHTML(v, canCatchNow) {
    var r = vehicleRarity(v);
    var isCaught = !!caught[V.key(v)];
    var side = isCaught
      ? '<span class="got">' + t("Mám") + "</span>"
      : canCatchNow
      ? '<button type="button" class="btn-mini" data-catch="' + v.id + '">' + t("Chytit") + "</button>"
      : starsHTML(r);
    return (
      '<div class="vrow' +
      (isCaught ? " is-caught" : "") +
      '" data-vid="' +
      v.id +
      '">' +
      vArtHTML(v) +
      '<div class="row-main"><div class="row-name">' +
      vNameHTML(v) +
      '</div><div class="row-sub">' +
      (STATE_LABEL[v.state] || "") +
      (v.built ? " · " + v.built : "") +
      "</div></div>" +
      '<div class="row-side">' +
      side +
      "</div></div>"
    );
  }

  // Dlaždice s velkým obrázkem: výběr mašinky na místě pro děti, které
  // ještě nečtou. Stejné data-vid / data-catch jako řádek, takže chování je stejné.
  function vTileHTML(v, canCatchNow) {
    var isCaught = !!caught[V.key(v)];
    var side = isCaught
      ? '<span class="got">' + t("Mám") + "</span>"
      : canCatchNow
      ? '<button type="button" class="btn-mini" data-catch="' + v.id + '">' + t("Chytit") + "</button>"
      : starsHTML(vehicleRarity(v));
    return (
      '<div class="vrow vtile' +
      (isCaught ? " is-caught" : "") +
      '" data-vid="' +
      v.id +
      '" aria-label="' +
      V.label(v) +
      '">' +
      vArtHTML(v) +
      '<div class="vtile-name">' +
      (v.nickname || v.number) +
      "</div>" +
      (v.nickname ? '<div class="vtile-num">' + v.number + "</div>" : "") +
      '<div class="vtile-side">' +
      side +
      "</div></div>"
    );
  }

  function vGridHTML(list, ready) {
    return '<div class="vgrid">' + list.map(function (v) { return vTileHTML(v, ready); }).join("") + "</div>";
  }

  function placeVehiclesHTML(loc, ready) {
    var todays = todaysEventVehicles(loc);
    var home = V.at(VEHICLES, loc.id).filter(function (v) {
      return todays.indexOf(v) < 0;
    });
    var html = "";
    if (todays.length) {
      html += '<h3 class="sheet-h">' + t("Dnes tu jsou ohlášené") + "</h3>" + vGridHTML(todays, ready);
    }
    if (home.length) {
      html +=
        '<h3 class="sheet-h">' +
        (loc.stops && loc.stops.length ? t("Na trati jezdí") : t("Mašinky, které tu bydlí")) +
        "</h3>" +
        vGridHTML(home, ready);
    }
    if (!todays.length && !home.length) {
      html += '<h3 class="sheet-h">' + t("Mašinky") + '</h3><p class="catch-help left">' + t("Seznam mašinek pro tohle místo zatím nemáme. Až tu nějakou uvidíš, najdeš ji v hledání.") + "</p>";
    }
    if (ready) {
      html +=
        '<div class="vsearch"><label for="vSearch">' + t("Vidíš jinou mašinku? Napiš její číslo nebo přezdívku:") + "</label>" +
        '<input id="vSearch" type="search" inputmode="search" autocomplete="off" placeholder="' + t("např. 477 nebo Albatros") + '">' +
        '<div id="vSearchResults"></div></div>';
    }
    return html;
  }

  function placeCatchBlockHTML(loc) {
    var st = catchState(loc);
    var stamp = caught[loc.id]
      ? '<p class="place-stamp">' +
        t("Razítko místa máš z {date}.", { date: dateText(caught[loc.id]) }) +
        (loanLocked(loc.id) ? "" : ' <button type="button" class="btn-link inline" id="uncatchPlaceBtn">' + t("Omyl? Vrátit") + "</button>") + "</p>"
      : "";
    if (st.ready) {
      return (
        '<p class="hunt-now">' + t("Jsi tady! Vyber mašinku, kterou opravdu vidíš, a chyť ji.") + "</p>" +
        (st.open && st.open.approx ? '<p class="catch-help">' + t("Čas je jen orientační, ověř ho u provozovatele.") + "</p>" : "") +
        (caught[loc.id] ? stamp : '<button type="button" class="btn-plain" id="placeStampBtn">' + t("Orazítkovat návštěvu místa") + "</button>")
      );
    }
    var km = distanceKm(loc);
    var label, help;
    if (isDormant(loc)) {
      label = st.near ? t("Teď tu nic nejede") : t("Zatím bez termínu");
      if (loc.touring) help = t("Tahle akce je pokaždé jinde. Kde a kdy bude příště, zatím není ohlášené. Až bude, najdeš to tady.");
      else help = t("Mašinky tu jdou chytit jen při akcích a další zatím není ohlášená. Až bude, termín najdeš tady.");
    } else if (st.near) {
      label = isRide(loc, st.next) ? t("Teď tu nic nejede") : t("Teď je zavřeno");
      help = st.next ? t("Přijď {when}.", { when: S.whenText(st.next.start, now()) }) : t("Další termín zatím neznáme, sleduj jízdní řád.");
      if (elsewhereEvent(loc, st.next) && !nearAny(st.next.places)) help = closedText(loc, st);
      if (st.next && st.next.approx) help += " " + t("Čas je jen orientační, ověř ho u provozovatele.");
    } else if (km != null) {
      label = t("Ještě {km}", { km: kmText(km) });
      var m = Math.round(CATCH_RADIUS_KM * 1000);
      if (st.open)
        help = isRide(loc, st.open)
          ? t("Až budeš do {m} m, půjdou mašinky chytit (jede do {time}).", { m: m, time: S.hhmm(st.open.end) })
          : t("Až budeš do {m} m, půjdou mašinky chytit (otevřeno do {time}).", { m: m, time: S.hhmm(st.open.end) });
      else if (st.next) help = t("Až budeš do {m} m, půjdou mašinky chytit, nejbližší termín {when}.", { m: m, when: S.whenText(st.next.start, now()) });
      else help = t("Až budeš do {m} m, půjdou mašinky chytit. Termín zatím neznáme.", { m: m });
      if ((st.open && st.open.approx) || (st.next && st.next.approx)) help += " " + t("Časy jsou orientační.");
    } else if (locationState === "denied") {
      label = t("Povol polohu");
      help = t("Bez polohy nepoznáme, že jsi na místě.");
    } else if (locationState === "unavailable") {
      label = t("Poloha nedostupná");
      help = t("Zkus to za chvíli znovu.");
    } else {
      label = t("Hledám polohu…");
      help = t("Chvilku strpení.");
    }
    return '<button class="btn-catch big" disabled>' + label + '</button><p class="catch-help">' + help + "</p>" + stamp;
  }

  // Akce je tentokrát jinde: napsat kde a dát navigaci rovnou tam.
  function elsewhereHTML(loc) {
    var st = catchState(loc);
    var e = elsewhereEvent(loc, st.open || st.next);
    if (!e) return "";
    var nav = "https://mapy.com/fnc/v1/route?end=" + e.lon + "," + e.lat;
    return (
      '<p class="notice elsewhere"><strong>' +
      (loc.touring
        ? t("Tahle akce je pokaždé jinde. {date} bude tady: {place}.", { date: dateText(e.date), place: esc(e.place) })
        : t("Pozor, akce {date} je jinde než obvykle: {place}.", { date: dateText(e.date), place: esc(e.place) })) +
      "</strong> " +
      '<a class="src" href="' + nav + '" target="_blank" rel="noopener">' + t("Navigovat v Mapy.com") + "</a></p>"
    );
  }

  // Místo bez ohlášené akce není slepá ulička: nabídneme nejbližší místa, kde
  // je do dvou týdnů otevřeno nebo něco jede a je tam co chytit.
  var INSTEAD_DAYS = 14;
  function insteadHTML(loc) {
    if (!isDormant(loc)) return "";
    var from = userPos || loc;
    var limit = new Date(now().getTime() + INSTEAD_DAYS * 86400000);
    var km = {};
    var list = LOCATIONS.filter(function (l) {
      if (l === loc || l.status === "byArrangement" || placeDone(l) || !V.at(VEHICLES, l.id).length) return false;
      var st = catchState(l);
      if (!st.open && !(st.next && st.next.start <= limit)) return false;
      km[l.id] = Math.min.apply(
        null,
        S.allPlaces(l, EVENTS, todayISO()).map(function (p) {
          return haversineKm(from.lat, from.lon, p.lat, p.lon);
        })
      );
      return true;
    })
      .sort(function (a, b) {
        return km[a.id] - km[b.id];
      })
      .slice(0, 2);
    if (!list.length) return "";
    return (
      '<h3 class="sheet-h">' + t("Kam zatím místo toho") + '</h3><div class="row-list">' +
      list
        .map(function (l) {
          return '<div class="row small" data-loc="' + l.id + '">' + rowHTML(l) + "</div>";
        })
        .join("") +
      "</div>"
    );
  }

  function sheetEventsHTML(loc) {
    var events = upcomingEventsFor(loc.id);
    if (!events.length) return "";
    return '<h3 class="sheet-h">' + t("Kdy jede") + '</h3><div class="timetable">' + events.map(eventRowStaticHTML).join("") + "</div>";
  }

  function eventRowStaticHTML(e) {
    var loc = locationById(e.locationId);
    var place = sourceLinkHTML(e);
    if (e.time) place = e.time.replace("-", "–") + (place ? " · " + place : "");
    if (typeof e.lat === "number" && userPos) {
      place = t("{km} odsud", { km: kmText(haversineKm(userPos.lat, userPos.lon, e.lat, e.lon)) }) + (place ? " · " + place : "");
    }
    if (loc && e.place && S.isElsewhere(loc, e)) place = esc(e.place) + (place ? " · " + place : "");
    var vs = V.forEvent(e, VEH_BY_ID);
    if (vs.length) place = t("Jede: {list}", { list: vs.map(V.label).join(", ") }) + (place ? " · " + place : "");
    return '<div class="tt-row static">' + timetableRowHTML(e, I.d("events", e, "title") || (loc ? loc.name : ""), place) + "</div>";
  }

  function placeInnerHTML(loc) {
    var k = kindOf(loc);
    var rows = [
      [t("Co tu je"), loc.code],
      [t("Typ"), loc.wheel],
      [t("Postaveno"), loc.built],
      [t("Provozovatel"), loc.operator],
      [t("Dostupnost"), STATUS_LABEL[loc.status]],
    ];
    if (loc.stops && loc.stops.length) {
      rows.push([
        t("Zastávky"),
        loc.stops
          .map(function (s) {
            return s.name;
          })
          .join(", "),
      ]);
    }
    var km = distanceKm(loc);
    var ready = catchState(loc).ready;
    var nVeh = V.at(VEHICLES, loc.id).length;
    var nGot = V.at(VEHICLES, loc.id).filter(function (v) {
      return caught[V.key(v)];
    }).length;
    return (
      '<div class="sheet-art kind-' +
      k +
      (nVeh ? " vpic scene" : "") +
      '" id="sheetArt">' +
      placeArtSVG(loc) +
      "</div>" +
      '<div class="sheet-body">' +
      '<div class="sheet-meta"><span>' +
      (isRide(loc) ? t("Trať a vlak") : t("Místo")) +
      "</span></div>" +
      '<h2 id="sheetTitle">' +
      loc.name +
      sayBtnHTML() +
      "</h2>" +
      '<p class="desc">' +
      I.d("locations", loc, "desc") +
      "</p>" +
      '<dl class="facts"><div><dt>' + t("Kdy") + "</dt><dd>" +
      whenLabel(loc, catchState(loc)) +
      "</dd></div>" +
      (km != null ? "<div><dt>" + t("Daleko") + "</dt><dd>" + kmText(km) + "</dd></div>" : "") +
      (nVeh ? "<div><dt>" + t("Mašinky") + "</dt><dd>" + t("{n} z {total}", { n: nGot, total: nVeh }) + "</dd></div>" : "") +
      "</dl>" +
      (loc.stops && loc.stops.length && !S.isMoved(loc, EVENTS, todayISO()) ? '<p class="stops-note">' + t("Chytat můžeš na kterékoli zastávce trasy.") + "</p>" : "") +
      elsewhereHTML(loc) +
      placeCatchBlockHTML(loc) +
      insteadHTML(loc) +
      placeVehiclesHTML(loc, ready) +
      sheetEventsHTML(loc) +
      (isDormant(loc) || S.isMoved(loc, EVENTS, todayISO()) ? "" : tripHTML(loc)) + // bez akce tady není proč sem jet
      '<details class="nerd"><summary>' + t("Pro fajnšmekry") + "</summary><dl>" +
      rows
        .filter(function (r) {
          return r[1] && r[1] !== "—";
        })
        .map(function (r) {
          return "<dt>" + r[0] + "</dt><dd>" + r[1] + "</dd>";
        })
        .join("") +
      (loc.source ? "<dt>" + t("Zdroj") + "</dt><dd>" + sourceLinkHTML(loc) + "</dd>" : "") +
      "</dl></details></div>"
    );
  }

  // Plán výletu: otevírací doba, parkování, vlak a navigace. Sbalené, ať
  // karta místa zůstane přehledná. Ukazuje jen to, co je ověřené v datech
  // (tripHours/tripParking + tripSource, train z tools/nearest-station.py).
  function tripTrainHTML(loc) {
    if (loc.stops && loc.stops.length) {
      return t("Tenhle vlak je sám výlet. Nastoupit můžeš v zastávkách: {list}.", {
        list: loc.stops
          .map(function (s) {
            return s.name;
          })
          .join(", "),
      });
    }
    var tr = loc.train;
    if (!tr) return "";
    var note = I.d("locations", loc, "trainNote") || tr.note;
    var html;
    if (tr.source) html = esc(tr.station) + (note ? ", " + esc(note) : "");
    else if (tr.km <= 2) html = t("{station}, {km} vzdušnou čarou", { station: esc(tr.station), km: kmText(tr.km) });
    else if (tr.km <= 6) html = t("Nejbližší vlak staví v {station}, {km} vzdušnou čarou. Dál pěšky, na kole nebo autobusem.", { station: esc(tr.station), km: kmText(tr.km) });
    else html = t("Vlakem to nejde dobře, nejbližší stanice {station} je {km} vzdušnou čarou.", { station: esc(tr.station), km: kmText(tr.km) });
    var idos = "https://idos.cz/vlakyautobusy/spojeni/?t=" + encodeURIComponent(tr.station);
    return html + ' <a class="src" href="' + idos + '" target="_blank" rel="noopener">' + t("Najít spojení") + "</a>";
  }

  function tripHTML(loc) {
    if (loc.status === "eventOnly" && !loc.stops && !loc.train) return "";
    var hours = I.d("locations", loc, "tripHours");
    var parking = I.d("locations", loc, "tripParking");
    var train = tripTrainHTML(loc);
    var rows = [];
    var check = loc.tripSource || sourceHref(loc.source);
    var checkLink = check ? ' <a class="src" href="' + check + '" target="_blank" rel="noopener">' + t("ověř před cestou") + "</a>" : "";
    if (hours) rows.push([t("Otevřeno"), esc(hours) + checkLink]);
    else if (!(loc.stops && loc.stops.length) && loc.status !== "eventOnly" && check) rows.push([t("Otevřeno"), t("Otevírací dobu najdeš na webu místa.") + checkLink]);
    if (train) rows.push([t("Vlakem"), train]);
    if (parking) rows.push([t("Parkování"), esc(parking)]);
    if (!loc.stops || !loc.stops.length) {
      var nav = "https://mapy.com/fnc/v1/route?end=" + loc.lon + "," + loc.lat;
      rows.push([t("Autem"), '<a class="src" href="' + nav + '" target="_blank" rel="noopener">' + t("Navigovat v Mapy.com") + "</a>"]);
    }
    if (!rows.length) return "";
    return (
      '<details class="nerd plan"><summary>' + t("Plán výletu") + "</summary><dl>" +
      rows
        .map(function (r) {
          return "<dt>" + r[0] + "</dt><dd>" + r[1] + "</dd>";
        })
        .join("") +
      "</dl>" +
      (loc.tripChecked ? '<p class="plan-note">' + t("Ověřeno {date}. Časy se mění, před cestou je radši zkontroluj.", { date: dateText(loc.tripChecked) }) + "</p>" : "") +
      "</details>"
    );
  }

  // Všechna místa mašinky jsou bez ohlášené akce a jinde ohlášená taky není.
  function vehicleAsleep(v) {
    var places = v.places || [];
    return (
      places.length > 0 &&
      !upcomingEventsWithVehicle(v).length &&
      places.every(function (id) {
        return !LOC_BY_ID[id] || LOC_BY_ID[id].retired || isDormant(LOC_BY_ID[id]);
      })
    );
  }

  function vehicleCatchBlockHTML(v) {
    var k = V.key(v);
    if (caught[k]) {
      return (
        '<div class="caught-stamp">' +
        t("Uloveno {date}", { date: dateText(caught[k]) }) +
        "</div>" +
        (loanLocked(k) ? "" : '<button type="button" class="btn-link" id="uncatchBtn">' + t("Omyl? Vrátit zpět") + "</button>")
      );
    }
    var ctx = readyContexts();
    if (ctx.length) {
      return (
        '<button class="btn-catch big" id="catchBtn">' + t("Vyfotit a chytit!") + "</button>" +
        '<button type="button" class="btn-plain" id="catchNoPhotoBtn">' + t("Chytit bez fotky") + "</button>" +
        '<p class="catch-help">' + t("Chytej jen mašinku, kterou máš opravdu před sebou. S fotkou bude známka v albu tvoje vlastní, bez fotky dostaneš kreslenou.") + "</p>"
      );
    }
    var help;
    if (locationState === "denied") help = t("Povol polohu, jinak nepoznáme, že jsi na místě.");
    else if (vehicleAsleep(v)) help = t("Teď nikde nejezdí a další akce s ní zatím není ohlášená. Zkus zatím jinou mašinku.");
    else if ((v.places || []).length) help = t("Chytit ji půjde, až budeš u ní a bude tam otevřeno nebo pojede. Kde bydlí, najdeš níž.");
    else if (upcomingEventsWithVehicle(v).length) help = t("Chytit ji půjde na akci, kde je ohlášená. Termíny najdeš níž.");
    else help = t("Kde teď je, nevíme. Až ji uvidíš na nějaké akci nebo v muzeu, najdeš ji v hledání.");
    return '<button class="btn-catch big" disabled>' + t("Až budeš u ní") + '</button><p class="catch-help">' + help + "</p>";
  }

  // „Řekni dítěti“: pro rodiče, schované pod jedním řádkem, ať detail
  // mašinky zůstane klidný (js/moments.js tell).
  function tellHTML(v) {
    if (!M) return "";
    var x = M.tell(v, now().getFullYear());
    return (
      '<details class="nerd tell"><summary>' + t("Řekni dítěti") + "</summary>" +
      "<p>" + x.fact + "</p><p><strong>" + t("Zeptej se:") + "</strong> " + esc(x.ask) + "</p>" +
      (x.answer ? '<details class="tell-ans"><summary>' + t("Odpověď") + "</summary><p>" + esc(x.answer) + "</p></details>" : "") +
      "</details>"
    );
  }

  function vehicleInnerHTML(v) {
    var k = vehicleKind(v);
    var r = vehicleRarity(v);
    var places = (v.places || [])
      .map(function (id) {
        return LOC_BY_ID[id];
      })
      .filter(Boolean);
    var evs = upcomingEventsWithVehicle(v);
    var km = vehicleDistanceKm(v);
    return (
      '<div class="sheet-art vpic kind-' +
      k +
      '" id="sheetArt">' +
      Pictures.svg(v) +
      "</div>" +
      '<div class="sheet-body">' +
      (sheetBack ? '<button type="button" class="btn-back" id="sheetBackBtn">← ' + sheetBack.label + "</button>" : "") +
      '<div class="sheet-meta">' +
      starsHTML(r) +
      "<span>" +
      RARITY_NAME[r] +
      "</span></div>" +
      '<h2 id="sheetTitle">' +
      (v.nickname || v.number) +
      sayBtnHTML() +
      "</h2>" +
      (v.nickname ? '<p class="vnum-big">' + v.number + "</p>" : "") +
      '<p class="desc">' +
      I.d("vehicles", v, "desc") +
      "</p>" +
      '<dl class="facts"><div><dt>' + t("Stav") + "</dt><dd>" +
      (STATE_LABEL[v.state] || "—") +
      "</dd></div>" +
      (v.built ? "<div><dt>" + t("Rok") + "</dt><dd>" + v.built + "</dd></div>" : "") +
      (km != null ? "<div><dt>" + t("Daleko") + "</dt><dd>" + kmText(km) + "</dd></div>" : "") +
      "</dl>" +
      vehicleCatchBlockHTML(v) +
      tellHTML(v) +
      (places.length
        ? '<h3 class="sheet-h">' + t("Kde ji potkáš") + '</h3><div class="row-list">' +
          places
            .map(function (l) {
              return '<div class="row small" data-loc="' + l.id + '">' + rowHTML(l) + "</div>";
            })
            .join("") +
          "</div>"
        : "") +
      (v.whereabouts ? '<p class="catch-help left">' + I.d("vehicles", v, "whereabouts") + ".</p>" : "") +
      (evs.length ? '<h3 class="sheet-h">' + t("Ohlášené jízdy") + '</h3><div class="timetable">' + evs.map(eventRowStaticHTML).join("") + "</div>" : "") +
      '<details class="nerd"><summary>' + t("Pro fajnšmekry") + "</summary><dl>" +
      "<dt>" + t("Číslo") + "</dt><dd>" +
      v.number +
      "</dd>" +
      "<dt>" + t("Druh") + "</dt><dd>" +
      KIND_LABEL[v.kind] +
      "</dd>" +
      (v.verifyNote ? "<dt>" + t("Poznámka") + "</dt><dd>" + v.verifyNote + "</dd>" : "") +
      (v.source ? "<dt>" + t("Zdroj") + "</dt><dd>" + sourceLinkHTML(v) + "</dd>" : "") +
      "</dl></details></div>"
    );
  }

  var KIND_LABEL = { steam: t("parní lokomotiva"), diesel: t("motorová lokomotiva"), electric: t("elektrická"), railcar: t("motorový vůz") };

  function bindVehicleRows(container) {
    container.querySelectorAll(".vrow").forEach(function (row) {
      bindActivate(row, function (ev) {
        var id = row.getAttribute("data-vid");
        openVehicle(id, active && active.type === "place" ? { type: "place", id: active.id, label: LOC_BY_ID[active.id].name } : null);
      });
    });
  }

  function renderSearchResults() {
    var input = document.getElementById("vSearch");
    var box = document.getElementById("vSearchResults");
    if (!input || !box) return;
    var hits = V.search(albumVehicles(), input.value).slice(0, 8);
    box.innerHTML = input.value.trim()
      ? hits.length
        ? vGridHTML(hits, true)
        : '<p class="catch-help left">' + t("Takovou mašinku zatím v seznamu nemáme. Razítko místa ale můžeš dostat.") + "</p>"
      : "";
    bindVehicleRows(box);
  }

  // ---------- Hlas (js/voice.js) ----------

  // Tlačítko s reproduktorem u nadpisu: řekne to znovu. Jen když telefon česky mluví.
  function sayBtnHTML() {
    if (!Voice || !Voice.canSay(activePhrases())) return "";
    return (
      ' <button type="button" class="btn-say" id="sayBtn" aria-label="' + t("Přečíst nahlas") + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="w" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>' +
      "</button>"
    );
  }

  // Věty pro otevřený detail, každá je jedna nahrávka (js/voice.js).
  function activePhrases() {
    if (!active || !Voice) return [];
    if (active.type === "vehicle") {
      var v = VEH_BY_ID[active.id];
      if (!v) return [];
      return Voice.vehiclePhrases(v, caught[V.key(v)] ? "caught" : canCatchVehicle() ? "ready" : "");
    }
    if (active.type === "badges") return Voice.badgesPhrases();
    if (active.type === "moment") {
      var m = M && M.byId(active.id);
      return m ? Voice.momentPhrases(m) : [];
    }
    if (active.type === "done") return Voice.donePhrases(!!doneVehicle(active), doneTask(active));
    if (active.type === "set") {
      var set = setById(active.id);
      return set ? Voice.setPhrases(set, setProgress(set)) : [];
    }
    var loc = LOC_BY_ID[active.id];
    return loc ? Voice.placePhrases(loc, canCatch(loc)) : [];
  }

  function speakActive() {
    if (Voice) Voice.say(activePhrases());
  }

  // Klíč rozbalovacího bloku: třída + text nadpisu (obsah okna se mění, pořadí
  // bloků taky, ale „Řekni dítěti“ zůstane „Řekni dítěti“).
  function detailsKey(d) {
    var sum = d.querySelector("summary");
    return d.className + "|" + (sum ? sum.textContent.trim() : "");
  }
  function openDetailsKeys(root) {
    var keys = [];
    root.querySelectorAll("details[open]").forEach(function (d) {
      keys.push(detailsKey(d));
    });
    return keys;
  }
  function reopenDetails(root, keys) {
    if (!keys.length) return;
    root.querySelectorAll("details").forEach(function (d) {
      if (keys.indexOf(detailsKey(d)) >= 0) d.open = true;
    });
  }

  function renderSheet() {
    if (!active) return;
    var content = document.getElementById("sheetContent");
    // Okno se překresluje i samo (nová poloha z GPS, odpočet času), takže si
    // pamatujeme všechna rozbalená „details“ a po překreslení je zase otevřeme.
    // Dřív se vracelo jen první, a na telefonu se tak „Odpověď“ nebo
    // „Pro fajnšmekry“ hned po rozbalení zase zabalily.
    var openKeys = openDetailsKeys(content);
    var searchVal = document.getElementById("vSearch") ? document.getElementById("vSearch").value : "";
    var searchFocused = document.activeElement && document.activeElement.id === "vSearch";
    if (active.type === "set" || active.type === "badges" || active.type === "moment") return renderSetSheet(content);
    if (active.type === "done") {
      content.innerHTML = doneInnerHTML(active);
      bindDoneSheet(content, active);
      var sayD = document.getElementById("sayBtn");
      if (sayD) sayD.addEventListener("click", speakActive);
      return;
    }
    if (active.type === "vehicle") {
      var v = VEH_BY_ID[active.id];
      if (!v) return;
      content.innerHTML = vehicleInnerHTML(v);
      if (caught[V.key(v)]) showPhotoIn(document.getElementById("sheetArt"), photoKeysFor(v));
      var btn = document.getElementById("catchBtn");
      if (btn)
        btn.addEventListener("click", function () {
          if (canCatchVehicle()) doCatch(V.key(v), V.label(v));
        });
      var npbtn = document.getElementById("catchNoPhotoBtn");
      if (npbtn)
        npbtn.addEventListener("click", function () {
          if (canCatchVehicle()) finishCatch(V.key(v), V.label(v));
        });
      var unbtn = document.getElementById("uncatchBtn");
      if (unbtn)
        unbtn.addEventListener("click", function () {
          doUncatch(V.key(v), V.label(v));
        });
      var back = document.getElementById("sheetBackBtn");
      if (back)
        back.addEventListener("click", function () {
          var b = sheetBack;
          sheetBack = null;
          showSheet(b);
        });
      content.querySelectorAll("[data-loc]").forEach(function (row) {
        bindActivate(row, function () {
          openSheet(row.getAttribute("data-loc"));
        });
      });
    } else {
      var loc = LOC_BY_ID[active.id];
      if (!loc) return;
      content.innerHTML = placeInnerHTML(loc);
      if (caught[loc.id]) showPhotoIn(document.getElementById("sheetArt"), [loc.id]);
      var ps = document.getElementById("placeStampBtn");
      if (ps)
        ps.addEventListener("click", function () {
          if (canCatch(loc)) finishCatch(loc.id, t("razítko: {name}", { name: loc.name }));
        });
      var up = document.getElementById("uncatchPlaceBtn");
      if (up)
        up.addEventListener("click", function () {
          doUncatch(loc.id, t("razítko: {name}", { name: loc.name }));
        });
      bindVehicleRows(content);
      content.querySelectorAll(".row[data-loc]").forEach(function (row) {
        bindActivate(row, function () {
          openSheet(row.getAttribute("data-loc"));
        });
      });
      var input = document.getElementById("vSearch");
      if (input) {
        input.value = searchVal;
        input.addEventListener("input", renderSearchResults);
        renderSearchResults();
        if (searchFocused) input.focus();
      }
    }
    // Tlačítko „Chytit“ v řádku: rovnou do detailu lokomotivy, tam je volba s fotkou / bez.
    content.querySelectorAll("[data-catch]").forEach(function (b) {
      b.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var id = b.getAttribute("data-catch");
        openVehicle(id, active && active.type === "place" ? { type: "place", id: active.id, label: LOC_BY_ID[active.id].name } : null);
      });
    });
    reopenDetails(content, openKeys);
    var say = document.getElementById("sayBtn");
    if (say) say.addEventListener("click", speakActive);
  }

  // Systémové „zpět“ (gesto na Androidu, tlačítko, tah od okraje v Safari)
  // nesmí zavřít celou appku, když je otevřený detail. Otevřený detail má proto
  // v historii prohlížeče jeden svůj záznam: „zpět“ ho sebere a detail zavře,
  // nebo udělá totéž co tlačítko „← …“ uvnitř detailu, pokud tam je.
  var sheetHist = false; // náš záznam je v historii navrchu
  var popPending = false; // history.back() od nás, popstate ještě nepřišel
  var pushAfterPop = false;
  function pushSheetState() {
    if (sheetHist) return;
    if (popPending) {
      pushAfterPop = true;
      return;
    }
    try {
      window.history.pushState({ lmSheet: 1 }, "", window.location.href);
      sheetHist = true;
    } catch (e) {}
  }
  function popSheetState() {
    pushAfterPop = false;
    if (!sheetHist) return;
    sheetHist = false;
    popPending = true;
    try {
      window.history.back();
    } catch (e) {
      popPending = false;
    }
  }
  window.addEventListener("popstate", function () {
    if (popPending) {
      popPending = false;
      if (pushAfterPop && active) {
        pushAfterPop = false;
        pushSheetState();
      }
      return;
    }
    if (!sheetHist || !active) return;
    sheetHist = false;
    var back = document.getElementById("sheetBackBtn");
    if (back) {
      back.click();
      if (active) pushSheetState();
      return;
    }
    closeSheet();
  });

  var lastFocus = null;
  function showSheet(target) {
    var wasOpen = !!active;
    if (!wasOpen) lastFocus = document.activeElement;
    pushSheetState();
    active = target;
    document.getElementById("sheetContent").innerHTML = "";
    renderSheet();
    document.getElementById("sheet").scrollTop = 0;
    // Stránka pod oknem se nesmí posouvat (kolečko myši, touchpad, prst).
    document.documentElement.classList.add("sheet-open");
    document.getElementById("scrim").classList.add("show");
    document.getElementById("sheet").classList.add("show");
    document.getElementById("sheetClose").focus();
  }
  function openSheet(id) {
    sheetBack = null;
    showSheet({ type: "place", id: id });
  }
  function openVehicle(id, back) {
    sheetBack = back || null;
    showSheet({ type: "vehicle", id: id });
  }
  function closeSheet() {
    popSheetState();
    document.documentElement.classList.remove("sheet-open");
    document.getElementById("scrim").classList.remove("show");
    document.getElementById("sheet").classList.remove("show");
    if (Voice) Voice.stop();
    active = null;
    sheetBack = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // Detail jde zavřít stažením prstem dolů, jako v nativních appkách.
  // Tah se chytí jen tehdy, když je detail odscrollovaný úplně nahoru a prst
  // jde dolů; jinak se detail normálně scrolluje. Krátký nebo pomalý tah
  // detail vrátí zpátky, aby se nezavřel omylem.
  function bindSheetDrag() {
    var sheet = document.getElementById("sheet");
    var scrim = document.getElementById("scrim");
    var g = null;
    function reset() {
      sheet.classList.remove("dragging");
      scrim.classList.remove("dragging");
      sheet.style.transform = "";
      scrim.style.opacity = "";
    }
    sheet.addEventListener(
      "touchstart",
      function (ev) {
        if (!active || ev.touches.length !== 1) return (g = null);
        var tch = ev.touches[0];
        g = { x: tch.clientX, y: tch.clientY, top: sheet.scrollTop <= 0, mode: null, dy: 0, t: Date.now(), lastY: tch.clientY, lastT: Date.now(), v: 0 };
      },
      { passive: true }
    );
    sheet.addEventListener(
      "touchmove",
      function (ev) {
        if (!g || ev.touches.length !== 1) return;
        var tch = ev.touches[0];
        var dx = tch.clientX - g.x;
        var dy = tch.clientY - g.y;
        if (!g.mode) {
          if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
          g.mode = g.top && dy > 0 && Math.abs(dy) > Math.abs(dx) && sheet.scrollTop <= 0 ? "drag" : "scroll";
          if (g.mode === "drag") {
            sheet.classList.add("dragging");
            scrim.classList.add("dragging");
          }
        }
        if (g.mode !== "drag") return;
        ev.preventDefault();
        g.dy = Math.max(0, dy);
        var now = Date.now();
        if (now > g.lastT) g.v = (tch.clientY - g.lastY) / (now - g.lastT);
        g.lastY = tch.clientY;
        g.lastT = now;
        sheet.style.transform = "translate(-50%, " + g.dy + "px)";
        scrim.style.opacity = String(Math.max(0, 1 - g.dy / (sheet.offsetHeight || 600)));
      },
      { passive: false }
    );
    function end() {
      if (!g) return;
      var drag = g.mode === "drag";
      var close = drag && (g.dy > Math.min(140, sheet.offsetHeight * 0.3) || (g.v > 0.6 && g.dy > 40));
      g = null;
      if (!drag) return;
      reset();
      if (close) {
        if (navigator.vibrate) navigator.vibrate(10);
        closeSheet();
      }
    }
    sheet.addEventListener("touchend", end);
    sheet.addEventListener("touchcancel", function () {
      g = null;
      reset();
    });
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

  // `series` = řada, ze které je to první chycená mašinka (pak razítko
  // dostane navíc pásku „Nová řada 477“), jinak null.
  function playCatchFx(series) {
    var fx = document.getElementById("stampFx");
    document.getElementById("stampDate").textContent = new Date().toLocaleDateString(I.locale());
    var ser = document.getElementById("stampSeries");
    if (ser) {
      ser.textContent = series ? t("Nová řada {series}", { series: series }) : "";
      ser.hidden = !series;
    }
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
    if (active) renderSheet();
    if (window.LM_MAP) window.LM_MAP.refresh();
  }

  // Chytit = vyfotit. Foťák otevřeme hned v kliknutí (jinak ho prohlížeč
  // zablokuje), chycení se zapíše až s fotkou. Fotka se nevyhodnocuje.
  function doCatch(key, label) {
    var input = document.getElementById("photoInput");
    input.value = "";
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var save = window.LM_PHOTOS
        ? window.LM_PHOTOS.compress(file).then(function (b) {
            return window.LM_PHOTOS.put(key, b);
          })
        : Promise.reject();
      save
        .catch(function () {
          showToast(t("Fotku se nepodařilo uložit, známka je ale tvoje."));
        })
        .then(function () {
          finishCatch(key, label);
        });
    };
    input.click();
  }

  // Kde dítě právě chytá: id míst, výletní vlak, běžící akce (pro zážitky).
  function catchContext() {
    var ctx = { at: now(), places: [], ride: false, event: false };
    readyContexts().forEach(function (c) {
      ctx.places.push(c.loc.id);
      if (c.loc.stops && c.loc.stops.length) ctx.ride = true;
      c.wins.forEach(function (w) {
        if (w.kind === "event") ctx.event = true;
      });
    });
    return ctx;
  }

  function locIds() {
    return LOCATIONS.map(function (l) {
      return l.id;
    });
  }

  // Zapíše zážitky do alba (klíč "z:<id>"), záloha v účtu je dostane taky.
  function addMoments(list, at) {
    list.forEach(function (m) {
      var k = M.key(m.id);
      if (caught[k]) return;
      caught[k] = at;
      emitAlbum("catch", { id: k, at: at });
    });
    if (list.length) saveState();
  }

  // Oslavy po chycení jdou po sobě, ať se nepřekrývají: odznak, zážitek, hodnost.
  var fxTimer = null;
  function playFxQueue(steps) {
    window.clearTimeout(fxTimer);
    (function next(i) {
      if (i >= steps.length) return;
      steps[i]();
      fxTimer = window.setTimeout(function () {
        next(i + 1);
      }, 2800);
    })(0);
  }

  function finishCatch(key, label) {
    var before = Object.assign({}, caught);
    var catchV = V.isVehicleKey(key) ? VEH_BY_ID[V.idFromKey(key)] : null;
    var newSer = catchV ? V.newSeries(catchV, before, VEHICLES) : null;
    var ctx = catchContext();
    caught[key] = new Date().toISOString();
    if (window.LM_STATS) window.LM_STATS.caught(ctx.places);
    var won = Sets ? Sets.newlyDone(allSets(), before, caught, VEHICLES, LOC_BY_ID) : [];
    var moments = M ? M.onCatch(before, caught, ctx, VEHICLES, locIds()) : [];
    rememberUndone(key, false);
    saveState();
    emitAlbum("catch", { id: key, at: caught[key] });
    if (moments.length) addMoments(moments, caught[key]);
    playCatchFx(newSer);
    renderProgress();
    // Po chycení klidná obrazovka „Hotovo“ s úkolem, ne hned další lov.
    // Zpátky k místu se dá dojít odkazem, nikdo dítě nepostrkuje.
    var back = active && active.type === "vehicle" ? sheetBack : active && active.type === "place" ? { type: "place", id: active.id, label: LOC_BY_ID[active.id].name } : null;
    sheetBack = null;
    showSheet({ type: "done", key: key, label: label, back: back && back.type === "place" ? back : null, picked: {}, offer: takeSaveOffer() });
    keepStorage(true);
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      if (newSer) showToast(t("První mašinka řady {series}! Nová známka v albu: {name}", { series: newSer, name: label }));
      else showToast(V.isVehicleKey(key) ? t("Nová známka v albu: {name}", { name: label }) : t("Máš {name}", { name: label }));
    }, 400);
    var steps = [];
    if (won.length)
      steps.push(function () {
        playBadgeFx(won);
      });
    if (moments.length)
      steps.push(function () {
        playMomentFx(moments);
      });
    var up = Levels.levelUp(before, caught, LOC_BY_ID);
    if (up > 0)
      steps.push(function () {
        playLevelFx(up);
      });
    if (steps.length)
      fxTimer = window.setTimeout(function () {
        playFxQueue(steps);
      }, 1700);
  }

  function doUncatch(key, label) {
    delete caught[key];
    if (V.isVehicleKey(key)) rememberUndone(key, true);
    if (window.LM_PHOTOS) window.LM_PHOTOS.remove(key).catch(function () {});
    saveState();
    emitAlbum("uncatch", { id: key });
    renderProgress();
    closeSheet();
    window.setTimeout(function () {
      renderExplore();
      renderCollection();
      showToast(t("Vráceno zpět: {name}", { name: label }));
    }, 200);
  }

  // Záložka přežije obnovení stránky i nové otevření appky: je v adrese
  // (#album …, funguje v každém prohlížeči i v appce na ploše) a v localStorage.
  var TAB_KEY = "vindobona_tab";
  function validTab(tab) {
    return tab && /^[a-z]+$/.test(tab) && document.getElementById("panel-" + tab) ? tab : null;
  }
  function savedTab() {
    var fromHash = validTab(window.location.hash.replace(/^#/, ""));
    if (fromHash) return fromHash;
    try {
      return validTab(window.localStorage.getItem(TAB_KEY));
    } catch (e) {
      return null;
    }
  }

  // Každá záložka si pamatuje, kam jsi v ní odscrolloval. Ťuknutí na už
  // otevřenou záložku vyjede nahoru (jako v nativních appkách).
  var tabScroll = {};
  function currentTab() {
    var p = document.querySelector(".panel.active");
    return p ? p.id.replace(/^panel-/, "") : null;
  }
  function selectTab(tab) {
    var from = currentTab();
    if (from === tab) {
      tabScroll[tab] = 0;
      try {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (e) {
        window.scrollTo(0, 0);
      }
      return;
    }
    if (from) tabScroll[from] = window.scrollY || 0;
    try {
      window.localStorage.setItem(TAB_KEY, tab);
    } catch (e) {}
    try {
      var hash = tab === "explore" ? "" : "#" + tab;
      if (window.location.hash !== hash)
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + hash);
    } catch (e) {}
    document.querySelectorAll(".panel").forEach(function (p) {
      p.classList.remove("active");
    });
    document.getElementById("panel-" + tab).classList.add("active");
    document.querySelectorAll("nav.tabbar button").forEach(function (b) {
      b.setAttribute("aria-selected", b.getAttribute("data-tab") === tab ? "true" : "false");
    });
    if (tab === "collection") renderCollection();
    if (tab === "calendar") renderCalendar();
    if (window.LM_MAP) window.LM_MAP.visible(tab === "map");
    setTopTab(tab);
    window.scrollTo(0, tabScroll[tab] || 0);
    updateCompactHeader();
  }

  // Zmenšená hlavička: po odscrollování ukáže místo názvu appky název záložky.
  // Dvě různé hranice (60 / 12 px), aby hlavička na hraně neposkakovala.
  function setTopTab(tab) {
    var head = document.querySelector("header.top");
    var label = document.querySelector('nav.tabbar button[data-tab="' + tab + '"] span');
    var el = document.getElementById("topTab");
    if (!head || !el) return;
    var has = tab !== "explore" && label;
    el.textContent = has ? label.textContent : "";
    head.classList.toggle("has-tab", !!has);
  }
  function updateCompactHeader() {
    var head = document.querySelector("header.top");
    if (!head) return;
    var y = window.scrollY || 0;
    var on = head.classList.contains("compact");
    if (!on && y > 60) {
      // Výška stránky se nesmí změnit (jinak by prohlížeč posunul scroll):
      // o co je hlavička menší, o to dostane průhledný okraj dole.
      var full = head.offsetHeight;
      head.classList.add("compact");
      head.style.marginBottom = Math.max(0, full - head.offsetHeight) + "px";
    } else if (on && y < 12) {
      head.classList.remove("compact");
      head.style.marginBottom = "";
    }
  }
  window.addEventListener("scroll", updateCompactHeader, { passive: true });

  function onPositionUpdate() {
    renderExplore();
    emitAlbum("pos", {});
    if (active) renderSheet();
    if (window.LM_MAP) window.LM_MAP.refresh();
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
      if (window.LM_STATS) window.LM_STATS.once("geoFail");
      onPositionUpdate();
      return;
    }
    locationState = "requesting";
    // Uvnitř muzea nebo depa bez signálu GPS často nechytí. Poloha z doby
    // před vstupem (nejvýš FIX_KEEP_MS stará) pak stačí: chyby „nejde
    // zjistit“ jen přejdeme. Když ještě žádnou nemáme, zkusíme jednou
    // polohu, kterou si telefon pamatuje z poslední chvíle.
    var FIX_KEEP_MS = 20 * 60 * 1000;
    var lastFixAt = 0;
    var triedRemembered = false;
    function onFix(pos) {
      userPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      lastFixAt = pos.timestamp || Date.now();
      locationState = "granted";
      onPositionUpdate();
    }
    function onFail(err) {
      if (!(err && err.code === 1) && userPos && Date.now() - lastFixAt < FIX_KEEP_MS) return;
      locationState = err && err.code === 1 ? "denied" : "unavailable";
      if (window.LM_STATS) window.LM_STATS.once(locationState === "denied" ? "geoDenied" : "geoFail");
      onPositionUpdate();
    }
    navigator.geolocation.watchPosition(
      onFix,
      function (err) {
        if (err && err.code !== 1 && !userPos && !triedRemembered) {
          triedRemembered = true;
          navigator.geolocation.getCurrentPosition(
            function (pos) {
              if (!userPos) onFix(pos);
            },
            function () {
              if (!userPos) onFail(err);
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: FIX_KEEP_MS }
          );
          return;
        }
        onFail(err);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 5000 }
    );
  }

  // Nová verze: sw.js se při každém vydání mění (CACHE v…), nový service
  // worker se hned ujme stránky (skipWaiting + clients.claim) a tady
  // přijde „controllerchange“. Běžící stránka má ale pořád starý kód,
  // tak dole ukážeme lištu s tlačítkem Obnovit. Appka spuštěná z plochy
  // se často jen vrací z pozadí a nenačítá se znovu, proto se o novou
  // verzi ptáme i při každém návratu do popředí (nejvýš jednou za 30 min).
  var UPDATE_CHECK_MS = 30 * 60 * 1000;

  function showUpdateBar() {
    var bar = document.getElementById("updateBar");
    if (!bar || !bar.hidden) return;
    bar.hidden = false;
    document.getElementById("updateReload").addEventListener("click", function () {
      window.location.reload();
    });
    document.getElementById("updateLater").addEventListener("click", function () {
      bar.hidden = true;
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    // Bez řídicího workeru = první spuštění, to je už nejnovější verze.
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (hadController) showUpdateBar();
      hadController = true;
    });
    navigator.serviceWorker
      .register("sw.js")
      .then(function (reg) {
        var lastCheck = Date.now();
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState !== "visible") return;
          if (Date.now() - lastCheck < UPDATE_CHECK_MS) return;
          lastCheck = Date.now();
          reg.update().catch(function () {});
        });
      })
      .catch(function () {});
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

    // Barva stavového řádku telefonu: při ruční volbě jedna barva, jinak podle systému.
    function applyThemeColor() {
      var metas = document.querySelectorAll('meta[name="theme-color"]');
      metas.forEach(function (m) {
        var forDark = (m.getAttribute("media") || "").indexOf("dark") >= 0;
        var dark = current === "dark" || (current === "auto" && forDark);
        m.setAttribute("content", dark ? "#1d1c22" : "#f3e7cf");
      });
    }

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
        applyThemeColor();
      });
    });
  }

  // Nastavení > Přidat na plochu: návod pro zařízení, které rodič drží.
  // Kde to prohlížeč umí (Chrome, Edge), nabídne i tlačítko instalace.
  var installEvent = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    installEvent = e;
    var b = document.getElementById("installBtn");
    if (b) b.hidden = false;
  });
  function initInstall() {
    var done = document.getElementById("installDone");
    var how = document.getElementById("installHow");
    var btn = document.getElementById("installBtn");
    if (!done || !how) return;
    function standalone() {
      return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    }
    if (standalone()) {
      done.hidden = false;
      how.hidden = true;
      return;
    }
    var ua = navigator.userAgent;
    var os = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      ? "ios" : /Android/.test(ua) ? "android" : "";
    if (os) {
      how.querySelectorAll(".install-os").forEach(function (el) {
        el.hidden = el.getAttribute("data-os") !== os;
      });
    }
    btn.hidden = !installEvent;
    btn.addEventListener("click", function () {
      if (!installEvent) return;
      var ev = installEvent;
      installEvent = null;
      btn.hidden = true;
      ev.prompt();
    });
    window.addEventListener("appinstalled", function () {
      done.hidden = false;
      how.hidden = true;
    });
  }

  // Nastavení > Hlas: zapnout/vypnout, a když telefon česky neumí, poradit.
  function initVoiceSwitch() {
    var wrap = document.getElementById("voiceSwitch");
    var help = document.getElementById("voiceHelp");
    if (!wrap || !Voice) return;
    function render() {
      var on = Voice.enabled();
      wrap.querySelectorAll("button").forEach(function (b) {
        b.classList.toggle("active", (b.getAttribute("data-voice") === "on") === on);
      });
      var st = Voice.status();
      help.textContent =
        st === "none"
          ? t("Nahrávky se ještě připravují. Až budou hotové, objeví se u nadpisů reproduktor.")
          : t("Klepněte na reproduktor u nadpisu mašinky, místa nebo odznaku a appka řekne, jak se jmenuje a co se děje. Pomůže dětem, které ještě neumí číst. Sama od sebe nemluví.");
      help.hidden = false;
    }
    wrap.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        var on = b.getAttribute("data-voice") === "on";
        Voice.setEnabled(on);
        render();
        if (active) renderSheet();
      });
    });
    Voice.onChange(function () {
      render();
      if (active) renderSheet();
    });
    render();
  }

  // Nastavení > Jazyk: čeština, nebo angličtina. Dokud si nikdo nevybere,
  // platí jazyk podle telefonu (js/i18n.js detect). Po změně se appka
  // načte znovu (texty se čtou jen jednou při startu).
  function initLangSwitch() {
    var wrap = document.getElementById("langSwitch");
    if (!wrap) return;
    var current = I.lang();
    wrap.querySelectorAll("button").forEach(function (b) {
      var c = b.getAttribute("data-lang");
      b.classList.toggle("active", c === current);
      b.setAttribute("aria-pressed", c === current ? "true" : "false");
      b.addEventListener("click", function () {
        if (c === current) return;
        I.setChoice(c);
        window.location.reload();
      });
    });
  }

  function start() {
    I.translateDOM(document.body);
    if (I.lang() === "en")
      document.querySelectorAll("[data-href-en]").forEach(function (a) {
        a.setAttribute("href", a.getAttribute("data-href-en"));
      });
    document.title = t("Lovci mašinek");
    loadState();
    renderProgress();
    initThemeSwitch();
    initVoiceSwitch();
    initInstall();
    initLangSwitch();
    renderExploreFilters();
    renderExplore();
    renderCollection();

    document.querySelectorAll("nav.tabbar button").forEach(function (b) {
      b.addEventListener("click", function () {
        selectTab(b.getAttribute("data-tab"));
      });
    });
    document.getElementById("scrim").addEventListener("click", closeSheet);
    bindSheetDrag();
    document.getElementById("sheetClose").addEventListener("click", closeSheet);
    document.getElementById("progressRing").addEventListener("click", function () {
      selectTab("collection");
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && active) closeSheet();
    });
    var startTab = savedTab();
    if (startTab && startTab !== "explore") selectTab(startTab);

    requestLocation();
    registerServiceWorker();
    if (Object.keys(caught).length) keepStorage(false);
    // Otevírací doby se mění s časem, tak jednou za minutu překreslit.
    window.setInterval(function () {
      renderExplore();
      emitAlbum("tick", {});
      // Detail s rozepsaným hledáním nepřekreslovat pod rukama.
      if (active && !(document.activeElement && document.activeElement.id === "vSearch")) renderSheet();
      if (window.LM_MAP) window.LM_MAP.refresh();
    }, 60000);

    window.LovciAlbum = {
      get: function () {
        return JSON.parse(JSON.stringify(caught));
      },
      replace: function (next) {
        next = migrateAlbum(JSON.parse(JSON.stringify(next || {})));
        var same = JSON.stringify(next) === JSON.stringify(caught);
        caught = next;
        saveState();
        if (!same) rerenderAll();
      },
      toast: showToast,
      // Jméno na průkazu lovce (js/cloud.js ho drží v účtu).
      name: hunterName,
      setName: function (v) {
        setHunterName(v, true);
      },
    };
    // Pro js/notify.js (akce v okolí a upozornění).
    window.LovciApp = {
      events: function () {
        return EVENTS;
      },
      locById: LOC_BY_ID,
      vehById: VEH_BY_ID,
      pos: function () {
        return userPos;
      },
      today: todayISO,
      kmText: kmText,
      openSheet: openSheet,
      selectTab: selectTab,
    };
    emitAlbum("ready", {});
  }

  // Pro mapu (js/map.js): data a pomocníci, ať se logika nepíše dvakrát.
  window.LM_APP = {
    locations: function () {
      return LOCATIONS;
    },
    events: function () {
      return EVENTS;
    },
    vehiclesAt: function (loc) {
      return V.at(VEHICLES, loc.id);
    },
    todaysEventVehicles: function (loc) {
      return todaysEventVehicles(loc);
    },
    userPos: function () {
      return userPos;
    },
    now: now,
    todayISO: todayISO,
    kindOf: kindOf,
    vehicleKind: vehicleKind,
    artSVG: function (loc) {
      return ART[kindOf(loc)];
    },
    isCaught: function (key) {
      return !!caught[key];
    },
    vKey: function (v) {
      return V.key(v);
    },
    placeDone: placeDone,
    catchState: catchState,
    isDormant: isDormant,
    isRide: isRide,
    rowHTML: rowHTML,
    bindActivate: bindActivate,
    el: el,
    openSheet: openSheet,
  };

  Promise.all([
    fetch("data/locations.json", { cache: "no-cache" }).then(function (r) {
      return r.json();
    }),
    fetch("data/events.json", { cache: "no-cache" })
      .then(function (r) {
        return r.json();
      })
      .catch(function () {
        return [];
      }),
    fetch("data/vehicles.json", { cache: "no-cache" }).then(function (r) {
      return r.json();
    }),
    // Překlady popisů z dat (data/en.json); bez nich zůstanou česky.
    I.lang() === "cs"
      ? null
      : fetch("data/" + I.lang() + ".json", { cache: "no-cache" })
          .then(function (r) {
            return r.ok ? r.json() : null;
          })
          .catch(function () {
            return null;
          }),
    fetch("data/updated.json", { cache: "no-cache" })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .catch(function () {
        return null;
      }),
  ])
    .then(function (results) {
      ALL_LOCATIONS = results[0];
      LOCATIONS = ALL_LOCATIONS.filter(function (l) {
        // Putovní akce se v nabídce objeví, až když je ohlášené kde a kdy.
        return !l.retired && !(l.touring && S.isDormant(l, results[1], now()));
      });
      EVENTS = results[1];
      VEHICLES = results[2];
      UPDATED = results[4] && results[4].checked;
      if (results[3]) I.addData(I.lang(), results[3]);
      ALL_LOCATIONS.forEach(function (l) {
        LOC_BY_ID[l.id] = l;
      });
      VEHICLES.forEach(function (v) {
        VEH_BY_ID[v.id] = v;
      });
      start();
    })
    .catch(function (err) {
      console.error("Nepodařilo se načíst data aplikace", err);
    });
})();
