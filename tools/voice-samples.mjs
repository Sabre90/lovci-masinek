#!/usr/bin/env node
// Ukázky různých hlasů Azure pro porovnání (jen pro výběr hlasu, appka je nepoužívá).
// Vypíše hlasy, které v oblasti umí česky, a namluví stejné věty každým kandidátem
// do samples/<jméno>.mp3. Spouští .github/workflows/ukazky-hlasu.yml.
import { writeFileSync, mkdirSync, existsSync } from "node:fs";

const key = process.env.AZURE_SPEECH_KEY;
const region = process.env.AZURE_SPEECH_REGION;
const base = `https://${region}.tts.speech.microsoft.com/cognitiveservices`;
const H = { "Ocp-Apim-Subscription-Key": key, "User-Agent": "lovci-masinek" };
mkdirSync("samples", { recursive: true });

const voices = await (await fetch(`${base}/voices/list`, { headers: H })).json();
const czech = voices.filter(
  (v) => v.Locale === "cs-CZ" || (v.SecondaryLocaleList || []).includes("cs-CZ") || /Multilingual|DragonHD/.test(v.ShortName)
);
writeFileSync(
  "samples/voices.json",
  JSON.stringify(czech.map((v) => ({ name: v.ShortName, type: v.VoiceType, gender: v.Gender, locale: v.Locale, cs: (v.SecondaryLocaleList || []).includes("cs-CZ"), styles: v.StyleList })), null, 1)
);
console.log(`Hlasů s češtinou / multilingual: ${czech.length}`);

const S = [
  "Papoušek. Parní lokomotiva. Můžeš ji chytit!",
  "Albatros. Parní lokomotiva. Už ji máš v albu.",
  "Kolínská řepařská drážka. Jsi na místě, můžeš chytat!",
  "Odznak Kafemlejnek. Máš dva z šesti.",
];
const body = (inner) => S.map(inner).join('<break time="700ms"/>');
const native = (name, prosody) => `<voice name="${name}">${prosody ? `<prosody ${prosody}>` : ""}${body((s) => s)}${prosody ? "</prosody>" : ""}</voice>`;
const multi = (name) => `<voice name="${name}"><lang xml:lang="cs-CZ">${body((s) => s)}</lang></voice>`;

const want = [
  ["1-vlasta-puvodni", native("cs-CZ-VlastaNeural", 'rate="-8%"')],
  ["2-vlasta-zivejsi", native("cs-CZ-VlastaNeural", 'rate="-3%" pitch="+6%" contour="(0%,+0%) (60%,+8%) (100%,-4%)"')],
  ["3-antonin", native("cs-CZ-AntoninNeural", "")],
  ["4-antonin-zivejsi", native("cs-CZ-AntoninNeural", 'rate="-3%" pitch="+4%"')],
];
const prefer = [
  "en-US-AvaMultilingualNeural", "en-US-EmmaMultilingualNeural", "en-US-AndrewMultilingualNeural",
  "de-DE-SeraphinaMultilingualNeural", "de-DE-FlorianMultilingualNeural", "en-US-BrianMultilingualNeural",
  "en-US-Ava:DragonHDLatestNeural", "en-US-Emma:DragonHDLatestNeural", "en-US-Andrew:DragonHDLatestNeural",
];
const have = new Set(czech.map((v) => v.ShortName));
// Nové české hlasy (např. MAI-Voice) mají přednost: jsou česky rodilé.
let i = 20;
for (const v of czech) if (v.Locale === "cs-CZ" && !/^cs-CZ-(Vlasta|Antonin)Neural$/.test(v.ShortName))
  want.push([`${i++}-${v.ShortName.replace(/^cs-CZ-/, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/-$/, "").toLowerCase()}`, native(v.ShortName, "")]);
i = 5;
for (const n of prefer) if (have.has(n)) want.push([`${i++}-${n.replace(/[^A-Za-z]+/g, "-").replace(/-Neural$|-$/g, "").toLowerCase()}`, multi(n)]);
// Hlasy s češtinou jako vedlejším jazykem, které nejsou v seznamu výše.
for (const v of czech) if (v.Locale !== "cs-CZ" && (v.SecondaryLocaleList || []).includes("cs-CZ") && !prefer.includes(v.ShortName) && i < 14)
  want.push([`${i++}-${v.ShortName.replace(/[^A-Za-z]+/g, "-").toLowerCase()}`, multi(v.ShortName)]);

for (const [file, voice] of want) {
  if (existsSync(`samples/${file}.mp3`)) continue;
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="cs-CZ">${voice}</speak>`;
  const r = await fetch(`${base}/v1`, {
    method: "POST",
    headers: { ...H, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3" },
    body: ssml,
  });
  if (!r.ok) {
    console.log(`PŘESKOČENO ${file}: ${r.status} ${(await r.text()).slice(0, 120)}`);
    continue;
  }
  writeFileSync(`samples/${file}.mp3`, Buffer.from(await r.arrayBuffer()));
  console.log(`OK ${file}`);
  await new Promise((res) => setTimeout(res, 500));
}
