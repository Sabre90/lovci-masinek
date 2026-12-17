// Kontrola popisu pro vyhledávače a AI: JSON-LD v index.html musí jít přečíst,
// llms.txt a sitemap.xml musí existovat a odkazovat na živou adresu.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const URL = "https://sabre90.github.io/lovci-masinek/";
let fail = 0;
const ok = (c, msg) => { if (!c) { console.error("CHYBA: " + msg); fail++; } };

const html = read("index.html");
const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
ok(m, "index.html nemá JSON-LD");
if (m) {
  let d = null;
  try { d = JSON.parse(m[1]); } catch (e) { ok(false, "JSON-LD nejde přečíst: " + e.message); }
  if (d) {
    ok(d["@context"] === "https://schema.org", "JSON-LD @context");
    ok(d.name === "Lovci mašinek", "JSON-LD name");
    ok(d.url === URL, "JSON-LD url");
    ok(d.offers && d.offers.price === "0", "JSON-LD offers.price");
    ok(!/DOPLNIT|TODO|XXX/.test(m[1]), "JSON-LD obsahuje zástupný text");
  }
}
const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
ok(desc.length >= 70 && desc.length <= 200, "meta description má mít 70–200 znaků (má " + desc.length + ")");
ok(/<link rel="canonical" href="https:\/\/sabre90\.github\.io\/lovci-masinek\/"/.test(html), "chybí canonical");

const llms = read("llms.txt");
ok(/^# Lovci mašinek/.test(llms), "llms.txt musí začínat nadpisem # Lovci mašinek");
ok(/\n> /.test(llms), "llms.txt nemá shrnutí v bloku >");
ok(llms.includes(URL), "llms.txt neodkazuje na appku");

const sm = read("sitemap.xml");
ok(sm.includes("<loc>" + URL + "</loc>"), "sitemap.xml neobsahuje adresu appky");

if (fail) process.exit(1);
console.log("SEO/AI popis OK");
