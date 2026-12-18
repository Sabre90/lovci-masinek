// Překlady: každý český text, který appka ukazuje, má mít anglický překlad.
// node tools/test-i18n.js
//
// Hledá t("…") a tn(n, "…") v js/*.js a pevné texty v index.html (textové
// uzly a aria-label / placeholder / title) a kontroluje js/lang/en.js:
// překlad existuje, má stejné {proměnné} a u tn je to dvojice [jedna, víc].
// Kontroluje i data/en.json: jen existující id a jen přeložitelná pole.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const I = require("../js/i18n.js");
const en = I.dict("en");

let failed = 0;
function t(name, fn) {
  try {
    fn();
    console.log("ok  " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n     " + e.message.split("\n").join("\n     "));
  }
}

const unq = (s) => JSON.parse('"' + s + '"');
const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");

function scanJS() {
  const out = { t: new Set(), tn: new Set() };
  const dir = path.join(ROOT, "js");
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".js") || f === "i18n.js") continue;
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of src.matchAll(/(?<![\w.])(?:I\.)?t\(\s*"((?:[^"\\]|\\.)*)"/g)) out.t.add(unq(m[1]));
    for (const m of src.matchAll(/(?<![\w.])(?:I\.)?tn\(\s*[^,()]+,\s*"((?:[^"\\]|\\.)*)"/g)) out.tn.add(unq(m[1]));
  }
  return out;
}

function decode(s) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}

function scanHTML() {
  let html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const out = new Set();
  html = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "");
  html = html.slice(html.indexOf("<body"));
  // Prvky s vlastním lang (přepínač jazyka) se nepřekládají.
  html = html.replace(/<(\w+)[^>]*\slang="[^"]*"[^>]*>[\s\S]*?<\/\1>/g, "");
  for (const m of html.matchAll(/(?:aria-label|placeholder|title)="([^"]+)"/g)) out.add(decode(m[1]));
  for (const m of html.matchAll(/>([^<]+)</g)) {
    const s = decode(m[1]).replace(/\s+/g, " ").trim();
    if (/\p{L}/u.test(s)) out.add(s);
  }
  return out;
}

const js = scanJS();
const html = scanHTML();

t("najde texty v kódu i v index.html", () => {
  assert.ok(js.t.size > 150, "t(): " + js.t.size);
  assert.ok(js.tn.size >= 5, "tn(): " + js.tn.size);
  assert.ok(html.size > 30, "index.html: " + html.size);
});

t("každý t() text má anglický překlad se stejnými {proměnnými}", () => {
  const bad = [];
  for (const k of [...js.t, ...html]) {
    if (typeof en[k] !== "string") bad.push("chybí: " + k);
    else if (vars(en[k]) !== vars(k)) bad.push("jiné proměnné: " + k + " → " + en[k]);
  }
  assert.deepStrictEqual(bad, []);
});

t("každý tn() text má anglickou dvojici [jedna, víc]", () => {
  const bad = [];
  for (const k of js.tn) {
    const e = en[k];
    if (!Array.isArray(e) || e.length !== 2) bad.push("chybí: " + k);
    else if (e.some((x) => vars(x) !== vars(k))) bad.push("jiné proměnné: " + k);
  }
  assert.deepStrictEqual(bad, []);
});

t("slovník nemá zapomenuté texty, které už appka nepoužívá", () => {
  const used = new Set([...js.t, ...js.tn, ...html]);
  const extra = Object.keys(en).filter((k) => !used.has(k));
  assert.deepStrictEqual(extra, []);
});

t("t, tn, d a jazyk", () => {
  I.use("en");
  assert.strictEqual(I.t("Jede {when}", { when: "Sat 10:00" }), "Runs Sat 10:00");
  assert.strictEqual(I.tn(1, "{n} mašinka", "{n} mašinky", "{n} mašinek"), "1 engine");
  assert.strictEqual(I.tn(7, "{n} mašinka", "{n} mašinky", "{n} mašinek"), "7 engines");
  assert.strictEqual(I.t("Text, který ve slovníku není"), "Text, který ve slovníku není");
  I.use("cs");
  assert.strictEqual(I.tn(3, "{n} mašinka", "{n} mašinky", "{n} mašinek"), "3 mašinky");
  assert.strictEqual(I.tn(5, "{n} mašinka", "{n} mašinky", "{n} mašinek"), "5 mašinek");
  assert.strictEqual(I.t("Jede {when}", { when: "so 10:00" }), "Jede so 10:00");
  I.addData("en", { vehicles: { x: { desc: "Blue" } } });
  assert.strictEqual(I.d("vehicles", { id: "x", desc: "Modrá" }, "desc"), "Modrá");
  assert.strictEqual(I.withLang("en", () => I.d("vehicles", { id: "x", desc: "Modrá" }, "desc")), "Blue");
  assert.strictEqual(I.withLang("en", () => I.d("vehicles", { id: "y", desc: "Zelená" }, "desc")), "Zelená");
  assert.strictEqual(I.lang(), "cs");
});

t("výchozí jazyk podle telefonu", () => {
  assert.strictEqual(I.detect(["cs-CZ", "en"]), "cs");
  assert.strictEqual(I.detect(["en-GB", "sk"]), "cs");
  assert.strictEqual(I.detect(["en-US"]), "en");
  assert.strictEqual(I.detect(["de-DE", "en"]), "en");
  assert.strictEqual(I.detect(["de-DE"]), "en");
  assert.strictEqual(I.detect([]), "cs");
});

t("data: data/en.json zná jen existující id a přeložitelná pole", () => {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/en.json"), "utf8"));
  const FIELDS = { locations: ["desc", "tripHours", "tripParking", "trainNote"], vehicles: ["desc", "whereabouts"], events: ["title", "desc"] };
  const ids = {
    locations: new Set(require("../data/locations.json").map((x) => x.id)),
    vehicles: new Set(require("../data/vehicles.json").map((x) => x.id)),
    events: new Set(require("../data/events.json").map((x) => x.id)),
  };
  const bad = [];
  for (const [kind, map] of Object.entries(data)) {
    if (kind.startsWith("_")) continue; // poznámka
    if (!FIELDS[kind]) {
      bad.push("neznámá sekce " + kind);
      continue;
    }
    for (const [id, tr] of Object.entries(map)) {
      // Prošlé akce mažeme i tady; neznámé místo nebo mašinka je chyba.
      if (!ids[kind].has(id) && kind !== "events") bad.push(kind + ": neznámé id " + id);
      for (const f of Object.keys(tr)) if (!FIELDS[kind].includes(f)) bad.push(kind + "/" + id + ": pole " + f);
    }
  }
  assert.deepStrictEqual(bad, []);
});

t("anglické texty mimo appku (časy, upozornění, odznaky, hlas)", () => {
  const S = require("../js/schedule.js");
  const N = require("../js/nearby.js");
  const Sets = require("../js/sets.js");
  const Voice = require("../js/voice.js");
  const now = new Date(2026, 11, 13, 9, 0); // neděle
  I.withLang("en", () => {
    assert.strictEqual(S.whenText(new Date(2026, 11, 13, 10, 0), now), "today at 10:00");
    assert.strictEqual(S.whenText(new Date(2026, 11, 19, 10, 0), now), "on Saturday at 10:00");
    assert.strictEqual(S.whenText(new Date(2026, 11, 27, 9, 30), now), "on Sunday 27 Dec at 9:30");
    assert.strictEqual(S.whenShort(new Date(2026, 11, 27, 9, 30), now), "Sun 27 Dec");
    assert.strictEqual(N.dayPhrase("2026-12-19", "2026-12-13"), "On Saturday");
    assert.strictEqual(N.kmPhrase(21), "20 km from you");
    const vehicles = require("../data/vehicles.json");
    const locations = require("../data/locations.json");
    const byId = Object.fromEntries(locations.map((l) => [l.id, l]));
    const sets = Sets.build(vehicles, byId);
    const steam = sets.find((s) => s.id === "druh:steam:3");
    assert.strictEqual(steam.title, "Steam hunter");
    assert.strictEqual(steam.sub, "3 steam engines");
    const papousek = vehicles.find((v) => v.id === "477-043");
    assert.deepStrictEqual(Voice.vehiclePhrases(papousek, "ready"), ["«Papoušek». Steam locomotive.", "You can catch it!"]);
    // Žádná anglická věta pro hlas nesmí obsahovat české slovo mimo «jméno».
    const texts = Voice.allTexts(vehicles, locations, sets);
    const czech = texts.map((x) => x.replace(/«[^»]*»/g, "")).filter((x) => /[ěščřžůťďň]/i.test(x));
    assert.deepStrictEqual(czech, []);
  });
  assert.strictEqual(S.whenText(new Date(2026, 11, 19, 10, 0), now), "v sobotu v 10:00");
});

if (failed) {
  console.log(failed + " test(s) failed");
  process.exit(1);
}
console.log("all ok");
