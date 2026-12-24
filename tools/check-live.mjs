// Běží na https://lovcimasinek.cz/ opravdu to, co je v main?
// Porovná živé soubory s větví main, stáří kalendáře a platnost certifikátu.
// Spouští .github/workflows/hlidani-webu.yml každý den. Ručně: node tools/check-live.mjs
// Potřebuje playwright-core a Chrome: ochrana Wedosu pouští skutečný prohlížeč,
// ale obyčejné skripty posílá do čekárny (HTTP 401).
// Problémy vypíše na řádky "- …" a skončí s kódem 1.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import tls from "node:tls";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || "playwright-core");

const HOST = "lovcimasinek.cz";
const ATTEMPTS = Number(process.env.ATTEMPTS || 3);
const WAIT_MIN = Number(process.env.WAIT_MIN || 6); // nasazení a mezipaměť GitHub Pages trvají až 10 minut
const MAX_DATA_AGE = 8; // kalendář se kontroluje každý čtvrtek, den navíc je rezerva
const MIN_CERT_DAYS = 7;

const git = (...args) => execFileSync("git", args, { maxBuffer: 1 << 28 });
const mainFile = (file) => git("show", "FETCH_HEAD:" + file);
const versionOf = (sw) => /const CACHE = "lovci-masinek-v(\d+)"/.exec(sw)?.[1];

const sha = (data) => createHash("sha256").update(data).digest("hex");

// Otevře web jako návštěvník s prázdnou mezipamětí a stáhne z něj soubory.
async function readSite(browser, paths) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    // Cizí služby (počítadlo, mapa, přihlášení) kontrola nepotřebuje a nemá je zatěžovat.
    await context.route((url) => url.host !== HOST, (route) => route.abort());
    const page = await context.newPage();
    const res = await page.goto(`https://${HOST}/`, { waitUntil: "load", timeout: 45000 });
    if (res.status() !== 200) throw new Error("HTTP " + res.status());
    const appRuns = await page
      .waitForFunction(() => window.LM_APP, null, { timeout: 15000 })
      .then(() => true, () => false);
    // Bez obcházení mezipaměti serveru: chceme vidět totéž co návštěvník.
    const files = await page.evaluate(async (list) => {
      const out = {};
      await Promise.all(list.map(async (path) => {
        try {
          const r = await fetch("/" + path, { signal: AbortSignal.timeout(30000) });
          if (!r.ok) throw new Error("HTTP " + r.status);
          const bytes = await r.arrayBuffer();
          const hash = await crypto.subtle.digest("SHA-256", bytes);
          out[path] = {
            hash: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join(""),
            text: /^(sw\.js|data\/updated\.json)$/.test(path) ? new TextDecoder().decode(bytes) : "",
          };
        } catch (e) {
          out[path] = { error: e.message };
        }
      }));
      return out;
    }, paths);
    return { appRuns, files };
  } finally {
    await context.close();
  }
}

function certDays() {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: HOST, port: 443, servername: HOST }, () => {
      const days = (new Date(socket.getPeerCertificate().valid_to) - Date.now()) / 864e5;
      socket.end();
      resolve(days);
    });
    socket.setTimeout(30000, () => socket.destroy(new Error("timeout")));
    socket.on("error", reject);
  });
}

async function check(browser) {
  const problems = [];
  git("fetch", "-q", "--depth=1", "origin", "main");
  const mainSw = mainFile("sw.js").toString();
  // Všechno, co si appka ukládá do telefonu. Chybějící soubor by zablokoval aktualizaci.
  const list = /const ASSETS = \[([\s\S]*?)\]/.exec(mainSw)?.[1] || "";
  const assets = [...list.matchAll(/"([^"]+)"/g)].map((m) => (m[1] === "." ? "" : m[1]));
  const want = versionOf(mainSw);
  if (!want || assets.length < 10) throw new Error("sw.js v main: nenašel jsem verzi nebo ASSETS");
  const paths = [...new Set([...assets, "sw.js", "data/updated.json"])];

  let site;
  try {
    site = await readSite(browser, paths);
  } catch (e) {
    return [`Web https://${HOST}/ se nenačetl (${e.message.split("\n")[0]}).`];
  }
  if (!site.appRuns) problems.push("Web se načetl, ale appka se nespustila.");
  const have = versionOf(site.files["sw.js"].text || "");
  if (want !== have) problems.push(`Na webu je verze ${have || "neznámá"}, správně má být ${want}.`);

  const failed = [];
  const different = [];
  for (const path of paths) {
    const file = path.split("?")[0] || "index.html";
    const got = site.files[path];
    if (got.error) failed.push(`${file} (${got.error})`);
    else if (got.hash !== sha(mainFile(file))) different.push(file);
  }
  if (failed.length) problems.push("Nenačetly se soubory: " + [...new Set(failed)].join(", ") + ".");
  if (different.length) problems.push("Na webu je jiný obsah než v main: " + [...new Set(different)].join(", ") + ".");

  try {
    const { checked } = JSON.parse(site.files["data/updated.json"].text);
    const age = Math.floor((Date.now() - Date.parse(checked)) / 864e5);
    if (!(age <= MAX_DATA_AGE)) problems.push(`Kalendář je zastaralý, naposledy zkontrolovaný ${checked}.`);
  } catch (e) {
    problems.push(`Datum poslední kontroly kalendáře nejde přečíst (${e.message}).`);
  }
  try {
    const days = await certDays();
    if (days < MIN_CERT_DAYS) problems.push(`Certifikát webu vyprší za ${Math.floor(days)} dní.`);
  } catch (e) {
    problems.push(`Certifikát webu nejde ověřit (${e.code || e.message}).`);
  }
  if (!problems.length) console.log(`OK: verze ${have}, ${paths.length} souborů souhlasí s main`);
  return problems;
}

const browser = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
let problems = [];
for (let i = 1; i <= ATTEMPTS; i++) {
  problems = await check(browser);
  if (!problems.length) break;
  console.error(`Pokus ${i}/${ATTEMPTS}: ${problems.join(" ")}`);
  if (i < ATTEMPTS) await new Promise((r) => setTimeout(r, WAIT_MIN * 60000));
}
await browser.close();
if (problems.length) {
  console.log(problems.map((p) => "- " + p).join("\n"));
  process.exitCode = 1;
}
