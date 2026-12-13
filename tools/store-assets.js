// Obrázky do obchodů (Google Play, App Store) přímo z appky.
//   node tools/store-assets.js [výstupní složka]      (výchozí store/out)
// Potřebuje Playwright s Chromiem (npm i playwright && npx playwright install chromium).
//
// Vyrobí pro češtinu i angličtinu:
//   play/phone-1..5.png        1080 × 2160  snímky pro Google Play (telefon)
//   appstore/iphone-1..5.png   1320 × 2868  snímky pro App Store (iPhone 6,9")
//   play/feature-graphic.png   1024 × 500   hlavní obrázek Google Play
// a jednou:
//   play-icon-512.png          512 × 512    ikona Google Play
//   appstore-icon-1024.png     1024 × 1024  ikona App Store (bez průhlednosti)
//
// Snímky se fotí z appky s vymyšleným albem u ČD Muzea Lužná v létě
// (hodiny prohlížeče posunuté na sobotu 12. 6. 2027, kdy je muzeum otevřené)
// a jízdní řád v prosinci 2026, kdy v datech jsou akce. Popisky nad snímky
// jsou v CAPTIONS níže.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "store", "out"));
const Pictures = require("../js/pictures.js");
const VEH = require("../data/vehicles.json");
const vehicles = VEH.vehicles || VEH;

const CAPTIONS = {
  cs: [
    ["Výlet za mašinkami", "Muzea, výtopny a parní jízdy seřazené podle vzdálenosti"],
    ["Vyber mašinku, kterou vidíš", "Každá lokomotiva v muzeu je jedna známka"],
    ["Chyť ji!", "Jen na místě, když je otevřeno nebo vlak jede"],
    ["Plň album a sbírej odznaky", "Běžné, vzácné i legendární mašinky"],
    ["Kdy mašinky vyjíždějí", "Parní jízdy a akce v jízdním řádu"],
  ],
  en: [
    ["A day out to see engines", "Museums, engine sheds and steam rides, nearest first"],
    ["Pick the engine you can see", "Every locomotive in the museum is one stamp"],
    ["Catch it!", "Only on the spot, while it is open or the train runs"],
    ["Fill your album, earn badges", "Common, rare and legendary engines"],
    ["When the engines come out", "Steam rides and events in the timetable"],
  ],
};
const NAME = { cs: ["Lovci mašinek", "Sbírej historické vlaky v Česku"], en: ["Engine Hunters", "Collect historic trains in Czechia"] };

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".webmanifest": "application/manifest+json" };

function serve() {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, path.normalize(p));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

const ALBUM = (() => {
  const c = {};
  const add = (ids, d) => ids.forEach((id, i) => (c["v:" + id] = `${d}T${10 + i}:1${i}:00.000Z`));
  add(["477-043", "498-022", "310-076", "313-432", "387-043", "t-435-0058", "t-478-3101"], "2027-05-22");
  add(["m-152-0002", "t-669-0001", "e-499-101"], "2027-05-08");
  c.luzna = "2027-05-22T10:00:00.000Z";
  return c;
})();

async function appPage(browser, base, lang, time) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 800 },
    deviceScaleFactor: 3,
    geolocation: { latitude: 50.1452, longitude: 13.7762 }, // ČD Muzeum Lužná
    permissions: ["geolocation"],
    locale: lang === "cs" ? "cs-CZ" : "en-GB",
    timezoneId: "Europe/Prague",
    colorScheme: "light",
    isMobile: true,
    hasTouch: true,
  });
  await ctx.addInitScript(([album, lang]) => {
    localStorage.setItem("vindobona_v1", JSON.stringify(album));
    localStorage.setItem("vindobona_lang", lang);
    localStorage.setItem("vindobona_stats", JSON.stringify({ day: "x", month: "x" })); // nepočítat
  }, [ALBUM, lang]);
  // Bez účtu, počítadla a mapových dlaždic.
  await ctx.route(/gstatic|googleapis|tile\.openstreetmap/, (r) => r.abort());
  await ctx.route("**/sw.js", (r) => r.fulfill({ status: 404, body: "" }));
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(time) });
  await page.goto(base + "index.html");
  await page.waitForTimeout(1500);
  return page;
}

async function captureApp(browser, base, lang) {
  const shots = [];
  const grab = async (page, wait = 700) => {
    await page.waitForTimeout(wait);
    shots.push(await page.screenshot());
  };
  const SUMMER = "2027-06-12T11:20:00+02:00";
  let page = await appPage(browser, base, lang, SUMMER);
  await grab(page); // 1 Lovit
  await (await page.$("#heroArea button")).click();
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const s = document.querySelector("#sheet");
    const h = [...s.querySelectorAll("h2,h3")].find((x) => /bydlí|live here/i.test(x.textContent));
    (h || s).scrollIntoView({ block: "start" });
  });
  await grab(page); // 2 mašinky v místě
  await (await page.$("#sheet [data-catch]")).click();
  await page.waitForTimeout(600);
  await page.click("#catchNoPhotoBtn");
  await grab(page, 150); // 3 razítko Uloveno!
  await page.context().close();
  page = await appPage(browser, base, lang, SUMMER);
  await page.click('nav [data-tab="collection"]');
  await grab(page); // 4 album
  await page.context().close();
  page = await appPage(browser, base, lang, "2026-12-15T10:00:00+01:00");
  await page.click('nav [data-tab="calendar"]');
  await grab(page); // 5 jízdní řád
  await page.context().close();
  return shots;
}

// Písmo vložené přímo, stránky z setContent si ho jinak nenačtou.
const FONT = `@font-face{font-family:"Zilla Slab";src:url(data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, "fonts", "ZillaSlab-Bold.woff2")).toString("base64")}) format("woff2");font-weight:700}`;
const PAPER = "#f3e7cf", INK = "#22232e", RED = "#c8372a", MUSTARD = "#e6ad2e", CARD = "#fffaf0";

function frameHTML(base, img, [title, sub], label, W, H) {
  const u = W / 1080; // měřítko podle šířky
  const shotW = Math.round(W * 0.78);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT}
  *{box-sizing:border-box}html,body{margin:0}
  body{width:${W}px;height:${H}px;overflow:hidden;background:${PAPER};color:${INK};font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;flex-direction:column;align-items:center}
  .cap{padding:${100 * u}px ${70 * u}px 0;text-align:center;height:${470 * u}px;flex:none}
  .lab{display:inline-block;font-weight:800;font-size:${30 * u}px;letter-spacing:.14em;text-transform:uppercase;color:${RED};border:${4 * u}px solid ${RED};border-radius:${10 * u}px;padding:${6 * u}px ${18 * u}px;transform:rotate(-2deg)}
  h1{font-family:"Zilla Slab",Georgia,serif;font-size:${96 * u}px;line-height:1.02;margin:${34 * u}px 0 ${22 * u}px}
  p{margin:0;font-size:${40 * u}px;line-height:1.3;color:#5d5a62;font-weight:600}
  .perf{width:100%;border-top:${5 * u}px dashed #d9c9a8;margin:0 0 ${56 * u}px;flex:none}
  .shot{width:${shotW}px;border:${8 * u}px solid ${INK};border-radius:${44 * u}px;overflow:hidden;box-shadow:${18 * u}px ${18 * u}px 0 ${INK};background:${CARD};flex:none}
  .shot img{display:block;width:100%}
  </style></head><body><div class="cap"><span class="lab">${label}</span><h1>${title}</h1><p>${sub}</p></div><div class="perf"></div>
  <div class="shot"><img src="data:image/png;base64,${img.toString("base64")}"></div></body></html>`;
}

function featureHTML(base, lang) {
  const pick = ["477-043", "m-152-0002"].map((id) => vehicles.find((v) => v.id === id)).filter(Boolean);
  const pics = pick.map((v) => `<div class="pic">${Pictures.svg(v)}</div>`).join("");
  const [name, sub] = NAME[lang];
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT}
  *{box-sizing:border-box}html,body{margin:0}
  body{width:1024px;height:500px;overflow:hidden;background:${MUSTARD};color:${INK};font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;padding:0 48px;gap:36px}
  .ticket{background:${CARD};border:5px solid ${INK};border-radius:18px;box-shadow:12px 12px 0 ${INK};padding:34px 36px 30px;width:470px;flex:none}
  .lab{font-weight:800;font-size:17px;letter-spacing:.14em;text-transform:uppercase;color:${RED}}
  h1{font-family:"Zilla Slab",Georgia,serif;font-size:72px;line-height:.98;margin:12px 0 16px}
  p{margin:0;font-size:24px;font-weight:700;line-height:1.25}
  .perf{border-top:4px dashed ${INK};margin:22px -36px 18px;opacity:.35}
  .stars{font-size:26px;letter-spacing:6px;color:${RED};font-weight:800}
  .pics{display:flex;flex-direction:column;gap:22px;width:390px;flex:none;margin-left:10px}
  .pic{background:${PAPER};border:4px solid ${INK};border-radius:12px;padding:6px 10px 0}
  .pic svg{display:block;width:100%;height:auto}
  .pic:nth-child(2){margin-left:40px;margin-right:-40px}
  </style></head><body><div class="ticket"><div class="lab">${lang === "cs" ? "Jízdenka · album známek" : "Ticket · stamp album"}</div>
  <h1>${name}</h1><p>${sub}</p><div class="perf"></div><div class="stars">★ ★★ ★★★</div></div><div class="pics">${pics}</div></body></html>`;
}

function iconHTML(base, size, opaque) {
  const svg = fs.readFileSync(path.join(ROOT, "icons", "icon.svg"), "utf8");
  return `<!doctype html><html><head><style>html,body{margin:0;background:${opaque ? MUSTARD : "transparent"}}svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`;
}

async function render(browser, html, W, H, file, opaque = true) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, omitBackground: !opaque });
  await page.close();
  console.log(path.relative(ROOT, file));
}

(async () => {
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  try {
    for (const lang of ["cs", "en"]) {
      const shots = await captureApp(browser, base, lang);
      for (let i = 0; i < shots.length; i++) {
        const cap = CAPTIONS[lang][i];
        await render(browser, frameHTML(base, shots[i], cap, NAME[lang][0], 1080, 2160), 1080, 2160, path.join(OUT, lang, "play", `phone-${i + 1}.png`));
        await render(browser, frameHTML(base, shots[i], cap, NAME[lang][0], 1320, 2868), 1320, 2868, path.join(OUT, lang, "appstore", `iphone-${i + 1}.png`));
      }
      await render(browser, featureHTML(base, lang), 1024, 500, path.join(OUT, lang, "play", "feature-graphic.png"));
    }
    await render(browser, iconHTML(base, 512, true), 512, 512, path.join(OUT, "play-icon-512.png"));
    await render(browser, iconHTML(base, 1024, true), 1024, 1024, path.join(OUT, "appstore-icon-1024.png"));
  } finally {
    await browser.close();
    srv.close();
  }
})();
