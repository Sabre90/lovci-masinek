#!/usr/bin/env node
// Vyrobí nahrávky hlasu (audio/*.mp3 + audio/index.json, další jazyky
// v audio/<jazyk>/) neuronovým hlasem Azure pro všechny věty, které appka
// umí říct (js/voice.js allTexts), v každém jazyce appky (js/i18n.js).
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
const I = require("../js/i18n.js");
const Voice = require("../js/voice.js");
const Sets = require("../js/sets.js");
const vehicles = require("../data/vehicles.json");
const locations = require("../data/locations.json");

// Hlas pro každý jazyk appky. Čeština: Tomas vybral z ukázek 2026-12-13
// (tools/voice-samples.mjs) nový český hlas Grant, bez úprav tempa a výšky.
// Angličtina: vícejazyčný mužský hlas, který umí přečíst česká jména
// (v textu «Papoušek») česky. Změna hlasu = <složka>/voice.txt se liší,
// takže se přegenerují všechny věty daného jazyka.
const VOICES = {
  cs: { voice: process.env.AZURE_VOICE || "cs-CZ-Grant:MAI-Voice-2.1", xmlLang: "cs-CZ", first: "cs-CZ-VlastaNeural" },
  en: { voice: process.env.AZURE_VOICE_EN || "en-US-AndrewMultilingualNeural", xmlLang: "en-US", first: "" },
};
const dry = process.argv.includes("--dry");
const key = process.env.AZURE_SPEECH_KEY;
const region = process.env.AZURE_SPEECH_REGION;

const byId = Object.fromEntries(locations.map((l) => [l.id, l]));
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// «jméno» = česky vyslovené jméno uvnitř cizojazyčné věty.
export function ssml(text, cfg) {
  const body = esc(text).replace(/«([^»]*)»/g, '<lang xml:lang="cs-CZ">$1</lang>');
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${cfg.xmlLang}"><voice name="${cfg.voice}">${body}</voice></speak>`;
}

async function synth(text, cfg) {
  const body = ssml(text, cfg);
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "lovci-masinek",
      },
      body,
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

async function generate(lang) {
  const cfg = VOICES[lang];
  const AUDIO = path.join(ROOT, Voice.dir(lang));
  const VOICE_FILE = path.join(AUDIO, "voice.txt");
  const texts = I.withLang(lang, () => Voice.allTexts(vehicles, locations, Sets.build(vehicles, byId)));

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
  let lastVoice = cfg.first; // první česká sada nahrávek ještě neměla voice.txt
  try {
    lastVoice = readFileSync(VOICE_FILE, "utf8").trim();
  } catch {}
  const sameVoice = lastVoice === cfg.voice;
  const missing = texts.filter((t) => !(sameVoice && manifest[t] === Voice.fileFor(t) && onDisk.has(Voice.fileFor(t))));
  console.log(`[${lang}] Vět: ${texts.length}, chybí nahrávek: ${missing.length} (${missing.join("").length} znaků)`);
  if (dry) {
    missing.slice(0, 20).forEach((t) => console.log("  " + t));
    return;
  }
  if (missing.length && (!key || !region)) {
    console.log("::warning::Chybí AZURE_SPEECH_KEY / AZURE_SPEECH_REGION v GitHub Secrets, nahrávky nevyrobeny.");
    return;
  }

  for (const t of missing) {
    const f = Voice.fileFor(t);
    writeFileSync(path.join(AUDIO, f), await synth(t, cfg));
    manifest[t] = f;
    console.log(`${lang}/${f}  ${t}`);
    await sleep(300);
  }

  // Jen platné věty, seřazené, ať je diff čitelný; staré soubory pryč.
  const keep = {};
  for (const t of [...texts].sort()) keep[t] = Voice.fileFor(t);
  for (const f of readdirSync(AUDIO)) {
    if (f.endsWith(".mp3") && !files[f]) unlinkSync(path.join(AUDIO, f));
  }
  writeFileSync(path.join(AUDIO, "index.json"), JSON.stringify(keep, null, 1) + "\n");
  writeFileSync(VOICE_FILE, cfg.voice + "\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const lang of I.LANGS) await generate(lang);
}
