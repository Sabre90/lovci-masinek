#!/usr/bin/env node
// Rozešle upozornění na akce v okolí (spouští .github/workflows/upozorneni.yml
// každý den odpoledne). Pro každý záznam push/{id} ve Firestore najde akce
// z data/events.json, které začnou zítra až za 3 dny do zvolené vzdálenosti
// od uloženého domova, a pošle jedno upozornění. Oznámené akce si zapíše do
// `sent`, aby nepřišly dvakrát. Neplatné odběry (telefon appku smazal,
// upozornění zakázal) maže.
//
// Potřebuje: npm install web-push
// Prostředí:
//   FIREBASE_SERVICE_ACCOUNT  JSON klíč servisního účtu (Firebase konzole)
//   VAPID_PRIVATE_KEY         soukromý klíč k vapidPublicKey z js/cloud-config.js
//   DRY_RUN=1                 jen vypsat, nic neposílat ani nezapisovat
//   TODAY=2026-12-17          jiný „dnešek“ (pro zkoušku)
//   FIRESTORE_EMULATOR_HOST   místní emulátor místo skutečné databáze (testy)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const N = require(path.join(ROOT, "js/nearby.js"));
const I = require(path.join(ROOT, "js/i18n.js"));

const FROM_DAY = 1; // zítra
const TO_DAY = 3; // nejpozději za 3 dny
const DRY = !!process.env.DRY_RUN;

function readJSON(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function cloudConfig() {
  const src = fs.readFileSync(path.join(ROOT, "js/cloud-config.js"), "utf8");
  const win = {};
  new Function("window", src)(win);
  return win.LOVCI_CLOUD || {};
}

function pragueToday() {
  const p = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date())
    .forEach((x) => (p[x.type] = x.value));
  return `${p.year}-${p.month}-${p.day}`;
}

// ---------- Firestore REST ----------

async function accessToken() {
  if (process.env.FIRESTORE_EMULATOR_HOST) return "owner";
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned =
    b64({ alg: "RS256", typ: "JWT" }) +
    "." +
    b64({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    });
  const sig = crypto.sign("RSA-SHA256", Buffer.from(unsigned), sa.private_key).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  if (!r.ok) throw new Error(`Přihlášení servisního účtu selhalo: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token;
}

function firestore(projectId, token) {
  const host = process.env.FIRESTORE_EMULATOR_HOST
    ? `http://${process.env.FIRESTORE_EMULATOR_HOST}`
    : "https://firestore.googleapis.com";
  const base = `${host}/v1/projects/${projectId}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  async function call(method, url, body) {
    const r = await fetch(url, { method, headers, body: body && JSON.stringify(body) });
    if (!r.ok && !(method === "DELETE" && r.status === 404)) throw new Error(`Firestore ${method} ${r.status}: ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  }
  return {
    async list(col) {
      const out = [];
      let page = "";
      do {
        const j = await call("GET", `${base}/${col}?pageSize=300${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`);
        out.push(...(j.documents || []));
        page = j.nextPageToken || "";
      } while (page);
      return out;
    },
    setSent(name, ids) {
      return call("PATCH", `${host}/v1/${name}?updateMask.fieldPaths=sent`, {
        fields: { sent: { arrayValue: { values: ids.map((s) => ({ stringValue: s })) } } },
      });
    },
    remove(name) {
      return call("DELETE", `${host}/v1/${name}`);
    },
  };
}

function plain(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(plain);
  return null;
}
function docData(d) {
  const o = {};
  for (const [k, v] of Object.entries(d.fields || {})) o[k] = plain(v);
  return o;
}

// ---------- Výběr akcí pro jeden odběr ----------

export function pickFor(sub, events, locById, today) {
  const sent = new Set(sub.sent || []);
  return N.soon(events, locById, N.fromCoarse(sub), today, {
    from: FROM_DAY,
    days: TO_DAY,
    radiusKm: N.RADII.includes(sub.r) ? sub.r : N.DEFAULT_RADIUS,
  }).filter((it) => !sent.has(it.event.id));
}

async function main() {
  const cfg = cloudConfig();
  const projectId = (cfg.firebase || {}).projectId;
  const publicKey = cfg.vapidPublicKey;
  const missing = [];
  if (!publicKey) missing.push("vapidPublicKey v js/cloud-config.js");
  if (!process.env.VAPID_PRIVATE_KEY) missing.push("tajemství VAPID_PRIVATE_KEY");
  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.FIRESTORE_EMULATOR_HOST) missing.push("tajemství FIREBASE_SERVICE_ACCOUNT");
  if (missing.length) {
    console.log(`Upozornění zatím nejsou nastavená, chybí: ${missing.join(", ")}. Návod: docs/upozorneni.md`);
    return;
  }

  const webpush = require("web-push");
  webpush.setVapidDetails("https://sabre90.github.io/lovci-masinek/", publicKey, process.env.VAPID_PRIVATE_KEY);

  const today = process.env.TODAY || pragueToday();
  const events = readJSON("data/events.json");
  const locById = Object.fromEntries(readJSON("data/locations.json").map((l) => [l.id, l]));
  const vehById = Object.fromEntries(readJSON("data/vehicles.json").map((v) => [v.id, v]));
  const known = new Set(events.map((e) => e.id));
  // Překlady názvů akcí pro odběry v jiném jazyce (pole `lang`, chybí = česky).
  for (const l of I.LANGS) {
    if (l !== "cs" && fs.existsSync(path.join(ROOT, `data/${l}.json`))) I.addData(l, readJSON(`data/${l}.json`));
  }

  const db = firestore(projectId, await accessToken());
  const docs = await db.list("push");
  let sentCount = 0,
    removed = 0,
    failed = 0;
  for (const d of docs) {
    const sub = docData(d);
    const items = pickFor(sub, events, locById, today);
    if (!items.length) continue;
    const lang = I.LANGS.includes(sub.lang) ? sub.lang : "cs";
    const msg = I.withLang(lang, () => N.pushText(items, today, vehById));
    msg.url = "./";
    msg.lang = lang;
    const ids = items.map((it) => it.event.id);
    if (DRY) {
      console.log(`[nanečisto] ${d.name.split("/").pop()}: ${msg.title} | ${msg.body.replace(/\n/g, " / ")}`);
      continue;
    }
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(msg),
        { TTL: 24 * 3600, urgency: "normal", topic: "akce" }
      );
      // Prošlé akce z `sent` vypadnou, aby seznam nerostl.
      const keep = (sub.sent || []).filter((id) => known.has(id));
      await db.setSent(d.name, [...new Set([...keep, ...ids])]);
      sentCount++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        await db.remove(d.name);
        removed++;
      } else {
        failed++;
        console.error(`Odeslání selhalo (${e.statusCode || e.message})`);
      }
    }
  }
  console.log(`Odběrů: ${docs.length}, posláno: ${sentCount}, smazáno neplatných: ${removed}, chyb: ${failed}`);
  if (failed && !sentCount) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}
