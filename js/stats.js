// Anonymous usage counter: how many phones opened the app on a given day
// and in a given month. No IDs, no cookies, nothing about the child or the
// album is sent. Each phone only remembers (in localStorage) which day and
// month it has already been counted for, then adds +1 to a shared counter:
//   stats/2026-12-13 { active, new }   phones that opened the app that day
//                                      (new = opened it for the first time)
//   stats/2026-12    { active }        phones that opened the app that month
// Firestore rules (firestore.rules) allow nothing but +1 on these fields and
// nobody can read them from the app; Tomas reads them in the Firebase console.
(function () {
  var cfg = (window.LOVCI_CLOUD || {}).firebase;
  if (!cfg || !cfg.apiKey || !cfg.projectId || !window.fetch) return;
  if (cfg.emulator || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;

  var KEY = "vindobona_stats"; // { day: "2026-12-13", month: "2026-12" }

  function today() {
    // Days follow Czech time, not UTC.
    var p = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date())
      .forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  }

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; }
  }

  function count() {
    var day = today();
    var month = day.slice(0, 7);
    var seen = load();
    var isNew = !seen;
    seen = seen || {};
    if (seen.day === day && seen.month === month) return;

    var base = "projects/" + cfg.projectId + "/databases/(default)/documents/stats/";
    var plusOne = { integerValue: "1" };
    var writes = [];
    if (seen.day !== day) {
      var fields = [{ fieldPath: "active", increment: plusOne }];
      if (isNew) fields.push({ fieldPath: "new", increment: plusOne });
      writes.push({ transform: { document: base + day, fieldTransforms: fields } });
    }
    if (seen.month !== month) {
      writes.push({ transform: { document: base + month, fieldTransforms: [{ fieldPath: "active", increment: plusOne }] } });
    }

    fetch("https://firestore.googleapis.com/v1/" + base.split("/documents/")[0] + "/documents:commit?key=" + encodeURIComponent(cfg.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ writes: writes }),
      credentials: "omit",
      keepalive: true,
    })
      .then(function (r) {
        // Remember only after the counter really went up, so a failed attempt
        // (offline, rules not published yet) is retried next time.
        if (r.ok) localStorage.setItem(KEY, JSON.stringify({ day: day, month: month }));
      })
      .catch(function () {});
  }

  function later() {
    if (window.requestIdleCallback) requestIdleCallback(count, { timeout: 5000 });
    else setTimeout(count, 2000);
  }

  if (document.readyState === "complete") later();
  else window.addEventListener("load", later, { once: true });
})();
