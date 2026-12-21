// Rozbalovací bloky (details) v okně místa a mašinky musí zůstat rozbalené,
// i když se okno samo překreslí (nová poloha z GPS chodí na telefonu každou
// chvíli). Dřív se po překreslení vrátil jen první blok, takže „Odpověď“
// v Řekni dítěti a „Pro fajnšmekry“ se na iPhonu hned zase zabalily.
// Spuštění: node tools/e2e-details.js .
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2] || '.';
const MIME = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); }).listen(8767);
const problems = [];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'cs-CZ', timezoneId: 'Europe/Prague', permissions: ['geolocation'], geolocation: { latitude: 50.08, longitude: 14.42 } });
  await ctx.addInitScript(() => localStorage.setItem('vindobona_intro_seen', '1'));
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-07-11T11:00:00+02:00') });
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  p.on('pageerror', e => problems.push('JS chyba: ' + e.message));
  await p.goto('http://localhost:8767/'); await p.waitForTimeout(1200);
  // GPS posune polohu → okno se překreslí.
  // Jednou za minutu se překresluje i podle času.
  const move = async () => { for (let i = 0; i < 3; i++) { await ctx.setGeolocation({ latitude: 50.08 + i * 1e-4, longitude: 14.42 }); await p.waitForTimeout(300); } await p.clock.runFor(61000); await p.waitForTimeout(200); };
  const openAll = async () => { for (let i = 0; ; i++) { const s = await p.$$('#sheetContent details:not([open]) > summary'); if (!s.length || i > 10) break; await s[0].tap(); await p.waitForTimeout(100); } };
  const state = () => p.$$eval('#sheetContent details', ds => ds.map(d => (d.querySelector('summary') || {}).textContent + '=' + d.open));
  const check = async (what) => {
    await openAll();
    const before = await state();
    if (!before.length) problems.push(what + ': žádný rozbalovací blok');
    if (before.some(s => s.endsWith('=false'))) problems.push(what + ': nejde rozbalit ' + before.join(', '));
    await move();
    const after = await state();
    if (after.join() !== before.join()) problems.push(what + ': po překreslení ' + after.join(', '));
  };
  // Mašinka s „Řekni dítěti“ i odpovědí (Papoušek) a místo s Plánem výletu.
  await p.evaluate(() => LM_APP.openSheet('luzna')); await p.waitForTimeout(400);
  await check('místo Lužná');
  await p.tap('#sheetContent .vrow[data-vid="477-043"]'); await p.waitForTimeout(400);
  if (!(await p.$('#sheetContent details.tell-ans'))) problems.push('Papoušek: chybí „Odpověď“');
  await check('mašinka Papoušek');
  // Záložky mimo okno: Nastavení (sbalené řádky) a Album (prázdná políčka po druzích).
  await p.click('#sheetClose'); await p.waitForTimeout(300);
  for (const [tab, sel] of [['settings', '#panel-settings details, details.set-more'], ['collection', 'details.ag-empty']]) {
    await p.tap(`nav.tabbar button[data-tab="${tab}"]`); await p.waitForTimeout(400);
    const sums = await p.$$(sel.split(', ').map(x => x + ':not([open]) > summary').join(', '));
    for (const s of sums) { if (await s.isVisible()) { await s.tap(); await p.waitForTimeout(60); } }
    const st = () => p.$$eval(sel, ds => ds.filter(d => d.offsetParent).map(d => (d.querySelector('summary') || {}).textContent.trim().slice(0, 20) + '=' + d.open));
    const before = await st();
    if (!before.length) problems.push(tab + ': žádný rozbalovací blok');
    if (before.some(x => x.endsWith('=false'))) problems.push(tab + ': nejde rozbalit ' + before.join(', '));
    await move();
    const after = await st();
    if (after.join() !== before.join()) problems.push(tab + ': po překreslení ' + after.join(', '));
  }
  await b.close(); srv.close();
  if (problems.length) { console.log('PROBLÉMY:\n' + problems.join('\n')); process.exit(1); }
  console.log('ok rozbalování (okno, nastavení, album) drží i po překreslení');
})();
