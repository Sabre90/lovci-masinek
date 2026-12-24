// Projde všechny odkazy v datech (zdroje, weby muzeí) a vypíše ty, které nefungují.
// Spouští .github/workflows/odkazy.yml. Výsledek vyhodnotí měsíční úloha v Claude:
// neúspěch ještě neznamená mrtvý odkaz, některé weby roboty nepouštějí.
import { readFileSync } from "node:fs";

const read = (name) => {
  const json = JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
  return Array.isArray(json) ? json : json[name];
};

const uses = new Map(); // adresa -> kde se používá
for (const name of ["locations", "vehicles", "events"]) {
  for (const item of read(name)) {
    if (item.retired) continue;
    for (const [field, value] of Object.entries(item)) {
      for (const [raw] of JSON.stringify(value).matchAll(/https?:\/\/[^\s"\\<>]+/g)) {
        let url = raw.replace(/[.,;:]+$/, "");
        if (url.endsWith(")") && !url.includes("(")) url = url.slice(0, -1);
        if (!uses.has(url)) uses.set(url, []);
        uses.get(url).push(`${name}/${item.id}.${field}`);
      }
    }
  }
}

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; link-checker)", "accept-language": "cs,en;q=0.5" };
const GONE_TITLE = /\b404\b|nenalezen|neexistuje|not found|doména.{0,20}(prodej|registrov)|domain.{0,20}for sale/i;
const bare = (host) => host.replace(/^www\./, "");

async function probe(url) {
  let res;
  try {
    res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
  } catch (e) {
    const code = e.cause?.code || e.name;
    return { kind: code === "ENOTFOUND" ? "MRTVÝ" : "NEJISTÝ", note: code };
  }
  if (res.status === 404 || res.status === 410) return { kind: "MRTVÝ", note: "HTTP " + res.status };
  if (!res.ok) return { kind: "NEJISTÝ", note: "HTTP " + res.status };
  const from = new URL(url);
  const to = new URL(res.url);
  if (/html/.test(res.headers.get("content-type") || "")) {
    const title = /<title[^>]*>([^<]*)/i.exec(await res.text().catch(() => ""))?.[1].trim() || "";
    if (GONE_TITLE.test(title)) return { kind: "MRTVÝ", note: `stránka hlásí „${title}“` };
  } else {
    await res.body?.cancel();
  }
  if (bare(from.host) !== bare(to.host)) return { kind: "PŘESMĚROVANÝ", note: "vede na " + res.url };
  if (to.pathname === "/" && from.pathname !== "/") return { kind: "PŘESMĚROVANÝ", note: "vede jen na úvodní stránku" };
  return { kind: "OK" };
}

// Weby se procházejí souběžně, stránky jednoho webu po jedné, ať je nezahltíme.
const byHost = Map.groupBy(uses.keys(), (url) => new URL(url).host);
const queue = [...byHost.values()];
const results = [];
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let urls; (urls = queue.shift()); ) {
    for (const url of urls) {
      let result = await probe(url);
      if (result.kind === "MRTVÝ" || result.kind === "NEJISTÝ") {
        await new Promise((r) => setTimeout(r, 10000));
        result = await probe(url);
      }
      results.push({ url, ...result });
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}));

for (const kind of ["MRTVÝ", "PŘESMĚROVANÝ", "NEJISTÝ"]) {
  for (const r of results.filter((x) => x.kind === kind).sort((a, b) => a.url.localeCompare(b.url))) {
    console.log(`${kind} | ${r.url} | ${r.note} | ${uses.get(r.url).join(", ")}`);
  }
}
const count = (kind) => results.filter((r) => r.kind === kind).length;
console.log(`CELKEM ${results.length} odkazů: ${count("OK")} v pořádku, ${count("MRTVÝ")} mrtvých, ${count("PŘESMĚROVANÝ")} přesměrovaných, ${count("NEJISTÝ")} nejistých`);
