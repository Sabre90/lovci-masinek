// Album nesmí zmizet: po prvním úlovku appka požádá prohlížeč o trvalé uložení
// a jednou nabídne uložení do účtu rodiče. Hlídá i čitelnost písma (kontrast)
// barev --red-text, --blue-text a --green-text v tmavém režimu.
// Spuštění: node tools/e2e-ulozeni.js . [složka na screenshoty]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2] || '.';
const out = process.argv[3];
if (out) fs.mkdirSync(out, { recursive: true });
const MIME = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); }).listen(8768);
const problems = [];
const FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0';
// name, zařízení, vzhled, má zmínit týden, přihlášený, čekaný počet žádostí po dvou úlovcích, jazyk
const CASES = [
  { name: 'iphone', dev: 'iPhone 13', theme: 'dark', week: true },
  { name: 'android', dev: 'Pixel 7', theme: 'light', week: false },
  { name: 'anglicky', dev: 'iPhone 13', theme: 'light', week: true, lang: 'en' },
  { name: 'prihlaseny', dev: 'Pixel 7', theme: 'light', signedIn: true },
  { name: 'firefox', dev: 'Pixel 7', theme: 'light', week: false, ua: FIREFOX, asks: 1 },
];
async function run(b, c) {
  const bad = (m) => problems.push(c.name + ': ' + m);
  const opts = { ...devices[c.dev], locale: 'cs-CZ', timezoneId: 'Europe/Prague', permissions: ['geolocation'], geolocation: { latitude: 50.08, longitude: 14.42 } };
  if (c.ua) opts.userAgent = c.ua;
  const ctx = await b.newContext(opts);
  await ctx.addInitScript((c) => {
    localStorage.setItem('vindobona_theme', c.theme);
    localStorage.setItem('vindobona_lang', c.lang || 'cs');
    if (c.signedIn) localStorage.setItem('vindobona_cloud_uid', 'x');
    // Prohlížeč žádost pokaždé odmítne, ať je vidět, kolikrát se appka ptá.
    navigator.storage.persisted = () => Promise.resolve(false);
    navigator.storage.persist = () => { window.__asks = (window.__asks || 0) + 1; return Promise.resolve(false); };
  }, c);
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-07-11T11:00:00+02:00') });
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  p.on('pageerror', e => bad('JS chyba: ' + e.message));
  await p.goto('http://localhost:8768/'); await p.waitForTimeout(1000);
  if (await p.evaluate(() => window.__asks)) bad('žádost o uložení už s prázdným albem');
  const at = await p.evaluate(() => { for (const l of LM_APP.locations()) { if (l.lat && LM_APP.catchState(l).open && LM_APP.vehiclesAt(l).length > 1) return { id: l.id, latitude: l.lat, longitude: l.lon }; } return null; });
  await ctx.setGeolocation({ latitude: at.latitude, longitude: at.longitude }); await p.waitForTimeout(1200);
  const hunt = async (i) => {
    await p.evaluate(id => LM_APP.openSheet(id), at.id); await p.waitForTimeout(250);
    await p.locator('#sheetContent .vrow').nth(i).click(); await p.waitForTimeout(250);
    await p.click('#catchNoPhotoBtn'); await p.waitForTimeout(500);
  };
  await hunt(0);
  const text = await p.evaluate(() => { const e = document.getElementById('saveOffer'); return e && e.textContent; });
  if (c.signedIn) { if (text) bad('nabídka i po přihlášení'); }
  else if (!text) bad('po prvním úlovku chybí nabídka');
  else {
    if (/týden|week/.test(text) !== c.week) bad('špatný text nabídky: ' + text);
    if (out) { await p.clock.runFor(9000); await p.waitForTimeout(300); await p.locator('#saveOffer').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${out}/${c.name}-nabidka.png` }); }
    await p.clock.runFor(61000); // samovolné překreslení okna nabídku nesmí sebrat
    if (!(await p.$('#saveOffer'))) bad('nabídka po překreslení zmizela');
    if (c.name === 'android') {
      await p.click('#saveOfferNo');
      if (await p.$('#saveOffer')) bad('„Teď ne“ nabídku nezavřelo');
    } else {
      await p.click('#saveOfferYes'); await p.waitForTimeout(400); await p.clock.runFor(1000); await p.waitForTimeout(500);
      if (!(await p.isVisible('#panel-settings #accountArea'))) bad('nabídka nevede k účtu v Nastavení');
      if (await p.evaluate(() => document.documentElement.classList.contains('sheet-open'))) bad('okno po nabídce zůstalo otevřené');
    }
  }
  await p.keyboard.press('Escape');
  await hunt(1);
  if (await p.$('#saveOffer')) bad('nabídka se ukázala podruhé');
  const asks = (await p.evaluate(() => window.__asks)) || 0;
  if (asks !== (c.asks || 2)) bad(`žádostí o trvalé uložení ${asks}, čekáno ${c.asks || 2}`);
  if (c.theme === 'dark') {
    const low = await p.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const lum = (h) => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const get = (n) => css.getPropertyValue(n).trim();
      const r = [];
      for (const f of ['--red-text', '--blue-text', '--green-text']) for (const g of ['--paper', '--card']) {
        const [a, b] = [lum(get(f)), lum(get(g))].sort((x, y) => y - x);
        const k = (a + 0.05) / (b + 0.05); if (!(k >= 4.5)) r.push(`${f} na ${g}: ${k.toFixed(2)}`);
      }
      return r;
    });
    if (low.length) bad('málo čitelné písmo: ' + low.join(', '));
    if (out) {
      await p.keyboard.press('Escape');
      for (const t of ['calendar', 'collection']) { await p.click(`nav.tabbar button[data-tab="${t}"]`); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/tmavy-${t}.png` }); }
    }
  }
  await ctx.close();
}
(async () => {
  const b = await chromium.launch();
  await Promise.all(CASES.map((c) => run(b, c).catch((e) => problems.push(c.name + ': ' + e.message.split('\n')[0]))));
  await b.close(); srv.close();
  if (problems.length) { console.log('PROBLÉMY:\n' + problems.join('\n')); process.exit(1); }
  console.log('ok žádost o trvalé uložení, nabídka účtu a čitelnost v tmavém režimu');
})();
