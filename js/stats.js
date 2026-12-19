// Anonymous usage counters. No IDs, no cookies, nothing about the child,
// the album or the position is sent: only "+1" into shared counters.
//
//   stats/2026-12-13   one document per day (Czech time)
//     active      phones that opened the app that day
//     new         of them opened it for the very first time
//     back        of them first opened it 7 or more days earlier
//     home        of them opened it from the home screen (installed)
//     installs    "add to home screen" done from the browser's own prompt
//     catches     locomotives / place stamps caught that day (all phones)
//     geoDenied   phones where the location permission was refused
//     geoFail     phones where the location could not be found
//     errors      phones where the app hit a JavaScript error
//     bots        visits by robots: search engines (Googlebot, Bingbot, ...),
//                 page checkers and automated browsers (our own tests too).
//                 Robots are counted ONLY here, so every other number is people.
//                 Also visits closed without a single touch (see below).
//
// A visit counts as a person only once someone touches, clicks, scrolls or
// types, or when the app was opened from the home screen. Mail link scanners
// (museums' e-mail servers open every link) and robots that pretend to be a
// normal phone never do that, so they are left out of every number. Until
// then the counts wait in memory; the "bots" field gets them instead when the
// page is closed without a single touch.
//   stats/2026-12      one document per month
//     active      phones that opened the app that month
//     new         of them opened it for the very first time
//     returned    phones that FIRST came this month and later came back
//                 after 7 or more days (counted once per phone, in the
//                 month the phone first came, so returned / new = retention)
//   statsPlaces/2026-12_<placeId> { catches }   catches at a place per month
//
// Each phone remembers in localStorage what it has already counted, so every
// "per phone" number above goes up at most once per phone per day/month.
// Counts that could not be sent (offline at a museum, say) wait in
// localStorage and go out the next time the phone is online.
// Firestore rules (firestore.rules) only allow small increments and nobody
// can read the numbers from the app; Tomas reads them in the Firebase console.
(function () {
  var cfg = (window.LOVCI_CLOUD || {}).firebase;
  var off =
    !cfg || !cfg.apiKey || !cfg.projectId || !window.fetch || !window.localStorage ||
    cfg.emulator || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  // Robots: search engines and page checkers say so in the user agent
  // (not just "bot": Cubot is a phone brand),
  // automated browsers (Playwright, Selenium, Lighthouse) set navigator.webdriver.
  var BOT_UA = /compatible;[^)]*(bot|crawl|spider|slurp)|googlebot|bingbot|applebot|seznambot|yandexbot|duckduckbot|baiduspider|petalbot|ahrefsbot|semrushbot|headless|lighthouse|pagespeed|google-inspectiontool|googleother|mediapartners|feedfetcher|bingpreview|facebookexternalhit|meta-externalagent|phantomjs|puppeteer|playwright|selenium/i;
  var bot = false;
  try {
    bot = navigator.webdriver === true || BOT_UA.test(navigator.userAgent || "");
  } catch (e) {}

  var KEY = "vindobona_stats"; // { day, month, first, returned }
  var OKEY = "vindobona_stats_once"; // { day, done: ["errors", ...] }
  var QKEY = "vindobona_stats_q"; // { "stats/2026-12-13": { catches: 2 }, ... }
  var MAX_DOCS = 90; // keep the waiting queue small if sending keeps failing

  function today() {
    var p = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date())
      .forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  }

  function daysBetween(a, b) {
    return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
  }

  function read(k) {
    try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; }
  }
  function write(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  // Is there a person? true = yes, false = waiting for the first touch.
  var human = false;
  var waiting = []; // add() calls made before the first touch

  function add(doc, field, n) {
    if (off || (bot && field !== "bots")) return;
    if (!human && field !== "bots") {
      waiting.push([doc, field, n]);
      return;
    }
    var q = read(QKEY) || {};
    q[doc] = q[doc] || {};
    q[doc][field] = (q[doc][field] || 0) + (n || 1);
    var docs = Object.keys(q);
    if (docs.length > MAX_DOCS) {
      docs.sort().slice(0, docs.length - MAX_DOCS).forEach(function (d) { delete q[d]; });
    }
    write(QKEY, q);
    soon();
  }

  // Per phone at most once a day (geoDenied, errors, ...).
  function once(field) {
    if (off) return;
    var day = today();
    var s = read(OKEY) || {};
    if (s.day !== day) s = { day: day, done: [] };
    if (s.done.indexOf(field) >= 0) return;
    s.done.push(field);
    write(OKEY, s);
    add("stats/" + day, field);
  }

  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  }

  function countVisit() {
    if (bot) return once("bots");
    var day = today();
    var month = day.slice(0, 7);
    var s = read(KEY);
    var isNew = !s;
    s = s || {};
    // Phones counted before "first" existed: the oldest day we know of.
    if (!s.first) s.first = isNew ? day : s.day || day;
    var dayDoc = "stats/" + day;
    var monthDoc = "stats/" + month;
    var oldPhone = daysBetween(s.first, day) >= 7;
    if (s.day !== day) {
      add(dayDoc, "active");
      if (isNew) add(dayDoc, "new");
      if (oldPhone) add(dayDoc, "back");
      if (standalone()) add(dayDoc, "home");
    }
    if (s.month !== month) {
      add(monthDoc, "active");
      if (isNew) add(monthDoc, "new");
    }
    if (oldPhone && !s.returned) {
      s.returned = true;
      add("stats/" + s.first.slice(0, 7), "returned");
    }
    s.day = day;
    s.month = month;
    write(KEY, s);
  }

  var timer = null;
  var sending = false;
  function soon() {
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, 3000);
  }

  function flush() {
    if (off || sending || navigator.onLine === false) return;
    var q = read(QKEY);
    if (!q || !Object.keys(q).length) return;
    var root = "projects/" + cfg.projectId + "/databases/(default)/documents";
    var writes = Object.keys(q).map(function (doc) {
      return {
        transform: {
          document: root + "/" + doc,
          fieldTransforms: Object.keys(q[doc]).map(function (f) {
            return { fieldPath: f, increment: { integerValue: String(q[doc][f]) } };
          }),
        },
      };
    });
    sending = true;
    fetch("https://firestore.googleapis.com/v1/" + root + ":commit?key=" + encodeURIComponent(cfg.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ writes: writes }),
      credentials: "omit",
      keepalive: true,
    })
      .then(function (r) {
        if (!r.ok) return;
        // Take away only what was sent; new counts may have arrived meanwhile.
        var now = read(QKEY) || {};
        Object.keys(q).forEach(function (doc) {
          if (!now[doc]) return;
          Object.keys(q[doc]).forEach(function (f) {
            now[doc][f] = (now[doc][f] || 0) - q[doc][f];
            if (now[doc][f] <= 0) delete now[doc][f];
          });
          if (!Object.keys(now[doc]).length) delete now[doc];
        });
        write(QKEY, now);
      })
      .catch(function () {})
      .then(function () { sending = false; });
  }

  // Errors in the app's own scripts only (not browser extensions).
  function ownError(file) {
    return !file || file.indexOf(location.origin) === 0;
  }
  window.addEventListener("error", function (e) {
    if (e && e.error && ownError(e.filename)) once("errors");
  });
  window.addEventListener("unhandledrejection", function () {
    once("errors");
  });
  window.addEventListener("appinstalled", function () {
    once("installs");
  });
  window.addEventListener("online", soon);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flush();
  });

  window.LM_STATS = {
    // places: ids of the places the child is at (usually one).
    caught: function (places) {
      var day = today();
      add("stats/" + day, "catches");
      (places || []).forEach(function (id) {
        if (/^[a-z0-9-]{1,80}$/.test(id)) add("statsPlaces/" + day.slice(0, 7) + "_" + id, "catches");
      });
    },
    once: once,
    bot: bot,
  };

  if (off) return;

  function confirmHuman() {
    if (human || bot) return;
    human = true;
    ["pointerdown", "touchstart", "keydown", "wheel", "scroll"].forEach(function (t) {
      window.removeEventListener(t, confirmHuman, true);
    });
    var w = waiting;
    waiting = [];
    w.forEach(function (a) {
      if (a) add(a[0], a[1], a[2]);
      else countVisit();
    });
  }
  if (!bot) {
    if (standalone()) human = true;
    ["pointerdown", "touchstart", "keydown", "wheel", "scroll"].forEach(function (t) {
      window.addEventListener(t, confirmHuman, { capture: true, passive: true });
    });
    // Closed without a single touch: most likely a robot, count it there.
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "hidden" || human || bot || !waiting.length) return;
      waiting = [];
      once("bots");
      flush();
    });
  }

  function later() {
    if (bot || human) countVisit();
    else waiting.push(null); // the visit itself, counted on the first touch
    if (window.requestIdleCallback) requestIdleCallback(flush, { timeout: 5000 });
    else setTimeout(flush, 2000);
  }
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later, { once: true });
})();
