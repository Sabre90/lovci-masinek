#!/usr/bin/env node
// Vyrobí nahrávky hlasu (audio/*.mp3 + audio/index.json) neuronovým hlasem
// Azure pro všechny věty, které appka umí říct (js/voice.js allTexts).
// Vyrábí jen chybějící, nepotřebné smaže. Spouští .github/workflows/nahravky.yml.
//
//   AZURE_SPEECH_KEY=… AZURE_SPEECH_REGION=westeurope node tools/make-audio.mjs
//   node tools/make-audio.mjs --dry   (jen vypíše, co chybí)
import { readFileSync, writeFileSync, unlinkSync, readdirSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const AUDIO = path.join(ROOT, "audio");
const Voice = require("../js/voice.js");
const Sets = require("../js/sets.js");
const vehicles = require("../data/vehicles.json");
const locations = require("../data/locations.json");

// Hlas vybral Tomas z ukázek 2026-12-13 (tools/voice-samples.mjs): nový český
// hlas Grant. Bez úprav tempa a výšky, ty zněly hůř. Změna hlasu = audio/voice.txt
// se liší, takže se přegenerují všechny věty.
const VOICE = process.env.AZURE_VOICE || "cs-CZ-Grant:MAI-Voice-2.1";
const VOICE_FILE = path.join(AUDIO, "voice.txt");
const dry = process.argv.includes("--dry");

const byId = Object.fromEntries(locations.map((l) => [l.id, l]));
const texts = Voice.allTexts(vehicles, locations, Sets.build(vehicles, byId));

// Dvě různé věty nesmí dostat stejný soubor.
const files = {};
for (const t of texts) {
  const f = Voice.fileFor(t);
  if (files[f] && files[f] !== t) throw new Error(`Kolize jména ${f}: „${files[f]}“ a „${t}“`);
  files[f] = t;
}

mkdirSync(AUDIO, { recursive: true });
let manifest = {};
try {
  manifest = JSON.parse(readFileSync(path.join(AUDIO, "index.json"), "utf8"));
} catch {}
const onDisk = new Set(readdirSync(AUDIO).filter((f) => f.endsWith(".mp3")));
let lastVoice = "cs-CZ-VlastaNeural"; // první sada nahrávek, ještě bez voice.txt
try {
  lastVoice = readFileSync(VOICE_FILE, "utf8").trim();
} catch {}
const sameVoice = lastVoice === VOICE;
const missing = texts.filter((t) => !(sameVoice && manifest[t] === Voice.fileFor(t) && onDisk.has(Voice.fileFor(t))));
console.log(`Vět: ${texts.length}, chybí nahrávek: ${missing.length} (${missing.join("").length} znaků)`);
if (dry) {
  missing.slice(0, 20).forEach((t) => console.log("  " + t));
  process.exit(0);
}

const key = process.env.AZURE_SPEECH_KEY;
const region = process.env.AZURE_SPEECH_REGION;
if (missing.length && (!key || !region)) {
  console.log("::warning::Chybí AZURE_SPEECH_KEY / AZURE_SPEECH_REGION v GitHub Secrets, nahrávky nevyrobeny.");
  process.exit(0);
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function synth(text) {
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="cs-CZ"><voice name="${VOICE}">${esc(text)}</voice></speak>`;
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "lovci-masinek",
      },
      body: ssml,
    });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    // Bezplatná úroveň má limit požadavků: počkat a zkusit znovu.
    if ((r.status === 429 || r.status >= 500) && attempt < 6) {
      await sleep(2000 * attempt);
      continue;
    }
    throw new Error(`Azure ${r.status} pro „${text}“: ${(await r.text()).slice(0, 200)}`);
  }
}

for (const t of missing) {
  const f = Voice.fileFor(t);
  writeFileSync(path.join(AUDIO, f), await synth(t));
  manifest[t] = f;
  console.log(`${f}  ${t}`);
  await sleep(300);
}

// Jen platné věty, seřazené, ať je diff čitelný; staré soubory pryč.
const keep = {};
for (const t of [...texts].sort()) keep[t] = Voice.fileFor(t);
for (const f of readdirSync(AUDIO)) {
  if (f.endsWith(".mp3") && !files[f]) unlinkSync(path.join(AUDIO, f));
}
writeFileSync(path.join(AUDIO, "index.json"), JSON.stringify(keep, null, 1) + "\n");
writeFileSync(VOICE_FILE, VOICE + "\n");
