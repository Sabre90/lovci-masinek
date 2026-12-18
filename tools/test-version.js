// Soubory appky v index.html musí mít v adrese verzi (?v=N) stejnou jako
// CACHE v sw.js. Jinak prohlížeč nebo CDN můžou dál posílat starý kód
// (stalo se 18. 12. 2026: Wedos CDN držel 30 dní starou verzi).
// Při zvýšení verze v sw.js zvyšte i ?v= v index.html a ASSETS v sw.js.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const m = /const CACHE = "lovci-masinek-v(\d+)"/.exec(sw);
if (!m) throw new Error("sw.js: nenašel jsem CACHE verzi");
const v = m[1];
let bad = 0;
const refs = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((x) => x[1]);
if (!refs.length) throw new Error("index.html: žádné skripty?");
for (const r of refs) {
  if (!r.endsWith("?v=" + v)) {
    console.error("index.html: " + r + " nemá ?v=" + v);
    bad++;
  }
  const file = r.split("?")[0];
  if (!fs.existsSync(path.join(root, file))) {
    console.error("index.html: " + file + " neexistuje");
    bad++;
  }
  if (!sw.includes('"' + file + "?v=" + v + '"')) {
    console.error("sw.js ASSETS: chybí " + file + "?v=" + v);
    bad++;
  }
}
if (bad) process.exit(1);
console.log("OK: " + refs.length + " souborů s ?v=" + v);
