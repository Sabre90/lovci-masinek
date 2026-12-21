// Místa „jen na akci“ bez ohlášené akce nesmí být slepá ulička: v seznamu jsou
// až za ostatními, detail řekne „Zatím bez termínu“ a nabídne jiný výlet.
// Akce si test podstrčí sám, ať nezávisí na aktuálním kalendáři.
// Spuštění: node tools/e2e-dormant.js . [složka na obrázky]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2] || '.', shots = process.argv[3];
const MIME = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); }).listen(8768);
const ID = 'depo-benesov-festival-parnich-lokomotiv';
const problems = [];
const ok = (c, m) => { if (!c) problems.push(m); };
(async () => {
  const b = await chromium.launch();
  const open = async (events, lat, lon) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', locale: 'cs-CZ', timezoneId: 'Europe/Prague', permissions: ['geolocation'], geolocation: { latitude: lat, longitude: lon } });
    await ctx.addInitScript(() => localStorage.setItem('vindobona_intro_seen', '1'));
    const p = await ctx.newPage();
    p.on('pageerror', e => problems.push('JS chyba: ' + e.message));
    await p.clock.install({ time: new Date('2026-12-22T11:00:00+01:00') });
    await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.route(/data\/events\.json/, r => r.fulfill({ json: events }));
    await p.goto('http://localhost:8768/'); await p.waitForTimeout(1200);
    return p;
  };
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  const text = p => p.$eval('#sheetContent', e => e.innerText);

  // 1) Bez akcí, kousek od Benešova (ale ne u depa).
  let p = await open([], 49.80, 14.70);
  ok(!/Benešov/.test(await p.$eval('#heroArea', e => e.innerText)), 'lístek nahoře posílá na místo bez akce');
  while (await p.$('.explore-more')) await p.click('.explore-more');
  const subs = await p.$$eval('#exploreList .row-sub', a => a.map(e => /další zatím není ohlášená/.test(e.innerText)));
  ok(subs.includes(true), 'v seznamu chybí místa bez akce');
  ok(subs.indexOf(true) > subs.lastIndexOf(false), 'místa bez akce nejsou až na konci seznamu');
  await p.locator('#exploreList .row', { hasText: 'další zatím není ohlášená' }).first().scrollIntoViewIfNeeded();
  await shot(p, '1-seznam');
  await p.evaluate(id => LM_APP.openSheet(id), ID); await p.waitForTimeout(500);
  let s = await text(p);
  ok(/Zatím bez termínu/.test(s), 'detail neříká „Zatím bez termínu“');
  ok(/Kam zatím místo toho/.test(s), 'detail nenabízí jiný výlet');
  ok(!/Plán výletu/.test(s), 'detail pořád ukazuje plán výletu');
  await shot(p, '2-detail');
  await p.tap('#sheetContent .vrow'); await p.waitForTimeout(400);
  ok(/Teď nikde nejezdí/.test(await text(p)), 'mašinka neříká, že teď nikde nejezdí');
  await p.evaluate(id => LM_APP.openSheet(id), ID); await p.waitForTimeout(300);
  const target = await p.$eval('#sheetContent .row[data-loc]', e => e.dataset.loc);
  await p.tap('#sheetContent .row[data-loc]'); await p.waitForTimeout(400);
  ok(target !== ID && !/Zatím bez termínu/.test(await text(p)), 'náhradní výlet vede zase na místo bez akce');

  // 2) Dítě stojí přímo u depa: dozví se, že tu nic nejede, a kam jinam.
  p = await open([], 49.7787, 14.6832);
  ok(/Benešov/.test(await p.$eval('#heroArea', e => e.innerText)), 'u depa není depo nahoře');
  await p.evaluate(id => LM_APP.openSheet(id), ID); await p.waitForTimeout(400);
  s = await text(p);
  ok(/Teď tu nic nejede/.test(s) && /Kam zatím místo toho/.test(s), 'u depa chybí vysvětlení nebo jiný výlet');

  // 3) S ohlášenou akcí se místo samo vrátí.
  p = await open([{ id: 'x', locationId: ID, date: '2027-05-01', time: '10:00-17:00', title: 'Májové setkání', source: 'https://example.com/a' }], 49.80, 14.70);
  ok(/Benešov/.test(await p.$eval('#heroArea', e => e.innerText)), 's akcí se místo nevrátilo dopředu');
  await p.evaluate(id => LM_APP.openSheet(id), ID); await p.waitForTimeout(400);
  s = await text(p);
  ok(!/Kam zatím místo toho/.test(s) && /Plán výletu/.test(s), 's akcí detail pořád vypadá jako bez termínu');

  // 4) Akce bude, ale jinde (festival se přestěhoval do Kolína).
  const moved = [{ id: 'x', locationId: ID, date: '2027-05-01', time: '10:00-17:00', title: 'Festival parních lokomotiv', place: 'Kolín, nádraží', lat: 50.0258, lon: 15.2137, source: 'https://example.com/a' }];
  p = await open(moved, 49.7787, 14.6832); // dítě stojí na starém místě
  await p.evaluate(id => LM_APP.openSheet(id), ID); await p.waitForTimeout(500);
  s = await text(p);
  ok(/jinde než obvykle: Kolín, nádraží/.test(s), 'detail neupozorní na nové místo');
  ok(!/Plán výletu/.test(s), 'detail naviguje na staré místo');
  ok(/end=15\.2137,50\.0258/.test(await p.$eval('#sheetContent .elsewhere a', e => e.href)), 'navigace nevede na nové místo');
  ok(/Ještě 4\d/.test(s), 'vzdálenost se počítá ke starému místu');
  await shot(p, '3-akce-jinde');

  // 5) Putovní akce (Den železnice): bez termínu v nabídce není, s termínem je tam, kde se koná.
  const DZ = 'narodni-den-zeleznice';
  const listed = p => p.evaluate(id => LM_APP.locations().some(l => l.id === id), DZ);
  p = await open([], 49.80, 14.70);
  ok(!(await listed(p)), 'putovní akce bez termínu je v nabídce');
  await p.evaluate(id => LM_APP.openSheet(id), DZ); await p.waitForTimeout(400);
  s = await text(p);
  ok(/pokaždé jinde/.test(s) && !/Daleko/.test(s), 'putovní akce bez termínu ukazuje vzdálenost nebo nevysvětlí proč');
  p = await open([{ id: 'y', locationId: DZ, date: '2027-09-11', time: '09:00-17:00', title: 'Národní den železnice', place: 'Kolín, nádraží', lat: 50.0258, lon: 15.2137, source: 'https://example.com/a' }], 50.0258, 15.2137);
  ok(await listed(p), 'ohlášená putovní akce není v nabídce');
  await p.evaluate(id => LM_APP.openSheet(id), DZ); await p.waitForTimeout(400);
  ok(/bude tady: Kolín, nádraží/.test(await text(p)), 'putovní akce neříká, kde bude');
  await shot(p, '4-putovni-akce');

  await b.close(); srv.close();
  if (problems.length) { console.log('PROBLÉMY:\n' + problems.join('\n')); process.exit(1); }
  console.log('ok místa bez ohlášené akce nejsou slepá ulička');
})();
