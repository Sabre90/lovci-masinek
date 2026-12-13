// Texty do obchodů (store/cs.md, store/en.md): všechna pole jsou a vejdou se
// do limitů Google Play a App Store.  node tools/test-store.js
const fs = require("fs");
const path = require("path");
const LIMITS = { name: 30, subtitle: 30, short: 80, promo: 170, keywords: 100, full: 4000, whatsnew: 500 };
let failed = 0;
for (const lang of ["cs", "en"]) {
  const md = fs.readFileSync(path.join(__dirname, "..", "store", lang + ".md"), "utf8");
  const fields = {};
  for (const m of md.matchAll(/^## `(\w+)`[^\n]*\n+```\n([\s\S]*?)\n```/gm)) fields[m[1]] = m[2];
  for (const [k, max] of Object.entries(LIMITS)) {
    const v = fields[k];
    const len = v == null ? -1 : [...v].length;
    let err = v == null ? "chybí" : !v.trim() ? "prázdné" : len > max ? `${len} znaků, limit ${max}` : "";
    if (!err && k === "keywords" && /,\s|\s,/.test(v)) err = "mezery kolem čárek";
    if (err) failed++;
    console.log(`${err ? "FAIL" : "ok  "} ${lang} ${k} (${len}/${max})${err ? " " + err : ""}`);
  }
}
if (failed) process.exit(1);
