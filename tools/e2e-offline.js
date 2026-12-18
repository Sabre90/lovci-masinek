// Chytání bez signálu (Playwright): appka se jednou načte se sítí, pak
//  1) bez sítě: znovu se otevře, ukáže místa, jde chytit mašinku,
//     reproduktor u karty otevřené se signálem pořád mluví;
//  2) slabý signál (server odpovídá až po 15 s): appka naběhne z uložené
//     kopie do pár sekund;
//  3) GPS uvnitř muzea: po první poloze přijde „nejde zjistit“ a appka
//     dál ví, kde dítě je; bez jakékoli polohy zkusí zapamatovanou.
// Spuštění: node tools/e2e-offline.js .   (Playwright jako u e2e-smoke.js)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] || '.');
const PORT = 8767, URL0 = `http://localhost:${PORT}/`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
let mode = 'up'; // up | down | slow
const sockets = new Set();
const srv = http.createServer((q, r) => {
  if (mode === 'down') return q.socket.destroy();
  const send = () => {
    let p = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (p.endsWith('/')) p += 'index.html';
    fs.readFile(p, (e, d) => {
      if (e) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
      r.end(d);
    });
  };
  if (mode === 'slow') setTimeout(send, 15000); else send();
});
srv.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
const problems = [];
const bad = (m) => { problems.push(m); console.log('FAIL ' + m); };
const ok = (m) => console.log('ok   ' + m);

(async () => {
  await new Promise((res) => srv.listen(PORT, res));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 412, height: 860 }, locale: 'cs-CZ', timezoneId: 'Europe/Prague', permissions: ['geolocation'], geolocation: { latitude: 50.08, longitude: 14.42 } });
  // Jen místní server, ostatní (Firebase, mapy) jako by nebylo.
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('vindobona_intro_seen', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => bad('JS chyba: ' + e.message));
  await p.clock.install({ time: new Date('2026-07-11T11:00:00+02:00') });

  // --- se sítí: první spuštění, service worker si uloží appku ---
  await p.goto(URL0);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); // teď už stránku řídí service worker
  await p.waitForFunction(() => !!navigator.serviceWorker.controller && window.LM_APP && LM_APP.locations().length);
  const target = await p.evaluate(() => { for (const l of LM_APP.locations()) { const v = LM_APP.vehiclesAt(l); const st = LM_APP.catchState(l); if (st.open && v.length > 1 && l.lat) return { id: l.id, lat: l.lat, lon: l.lon }; } return null; });
  if (!target) { bad('nenašlo se otevřené místo'); return finish(b); }
  await ctx.setGeolocation({ latitude: target.lat, longitude: target.lon });
  await p.waitForTimeout(1200);
  // Karta mašinky otevřená se signálem: nahrávky se stáhnou dopředu.
  await p.evaluate((id) => LM_APP.openSheet(id), target.id); await p.waitForTimeout(300);
  await p.click('#sheetContent .vrow'); await p.waitForTimeout(1500);
  const speakerOnline = !!(await p.$('#sayBtn'));
  const audioCached = await p.evaluate(async () => (await (await caches.open('lm-audio-v1')).keys()).length);
  if (audioCached > 0) ok(`nahrávky karty uložené dopředu (${audioCached})`); else bad('nahrávky se neuložily dopředu');
  await p.keyboard.press('Escape');

  // --- bez sítě ---
  mode = 'down'; sockets.forEach((s) => s.destroy());
  await ctx.setOffline(true);
  await p.reload();
  await p.waitForFunction(() => window.LM_APP && LM_APP.locations().length, null, { timeout: 8000 }).then(() => ok('bez sítě: appka se otevřela s místy'), () => bad('bez sítě: appka se neotevřela'));
  await p.waitForTimeout(1200);
  const before = await p.textContent('#progressCount');
  await p.evaluate((id) => LM_APP.openSheet(id), target.id); await p.waitForTimeout(300);
  await p.click('#sheetContent .vrow'); await p.waitForTimeout(300);
  const speakerOffline = !!(await p.$('#sayBtn'));
  if (speakerOnline && !speakerOffline) bad('bez sítě: reproduktor u uložené karty zmizel');
  else if (speakerOnline) ok('bez sítě: reproduktor u uložené karty zůstal');
  const partial = await p.evaluate(async () => {
    const keys = await (await caches.open('lm-audio-v1')).keys();
    if (!keys.length) return null;
    const r = await fetch(keys[0].url, { headers: { Range: 'bytes=0-99' } });
    return { status: r.status, len: (await r.arrayBuffer()).byteLength, range: r.headers.get('content-range') };
  });
  if (partial && partial.status === 206 && partial.len === 100) ok('bez sítě: nahrávka jde přehrát po kouscích (206)'); else bad('bez sítě: nahrávka ' + JSON.stringify(partial));
  if (!(await p.$('#catchNoPhotoBtn'))) bad('bez sítě: chybí Chytit bez fotky');
  else {
    await p.click('#catchNoPhotoBtn'); await p.waitForTimeout(2000);
    const after = await p.textContent('#progressCount');
    if (after !== before) ok(`bez sítě: mašinka chycená (${before} → ${after})`); else bad('bez sítě: chycení nic nepřidalo');
    await p.keyboard.press('Escape');
  }
  await p.click('nav.tabbar button[data-tab="map"]'); await p.waitForTimeout(1500);
  const mapOk = await p.evaluate(() => ({ leaflet: !!document.querySelector('#mapBox.leaflet-container'), note: !document.getElementById('mapOffline').hidden }));
  if (mapOk.leaflet && mapOk.note) ok('bez sítě: mapa s místy a poznámkou o podkladu'); else bad('bez sítě: mapa ' + JSON.stringify(mapOk));
  await p.click('nav.tabbar button[data-tab="explore"]');

  // --- slabý signál ---
  // Pozor: po návratu signálu se stránka sama obnoví (js/cloud.js, když se
  // Firebase nenačetl), proto nejdřív pomalý server a pak chvilku počkat.
  mode = 'slow';
  await ctx.setOffline(false);
  await p.waitForTimeout(500);
  const t0 = Date.now();
  await p.goto(URL0, { waitUntil: 'commit', timeout: 15000 }).catch((e) => bad('slabý signál: ' + e.message.split('\n')[0]));
  await p.waitForFunction(() => window.LM_APP && LM_APP.locations().length, null, { timeout: 12000 }).then(
    () => { const s = (Date.now() - t0) / 1000; if (s < 6) ok(`slabý signál: appka naběhla za ${s.toFixed(1)} s`); else bad(`slabý signál: appka naběhla až za ${s.toFixed(1)} s`); },
    () => bad('slabý signál: appka nenaběhla do 12 s')
  );
  mode = 'up';
  await ctx.close();

  // --- slabý signál hned (bez předchozího výpadku): čeká se jednou 3,5 s ---
  {
    const c = await b.newContext({ viewport: { width: 412, height: 860 }, locale: 'cs-CZ' });
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    const q = await c.newPage();
    q.on('pageerror', (e) => bad('JS chyba: ' + e.message));
    await q.goto(URL0);
    await q.evaluate(() => navigator.serviceWorker.ready);
    await q.reload();
    await q.waitForFunction(() => !!navigator.serviceWorker.controller && window.LM_APP && LM_APP.locations().length);
    mode = 'slow';
    const t1 = Date.now();
    await q.goto(URL0, { waitUntil: 'commit', timeout: 15000 }).catch((e) => bad('slabý signál: ' + e.message.split('\n')[0]));
    await q.waitForFunction(() => window.LM_APP && LM_APP.locations().length, null, { timeout: 12000 }).then(
      () => { const s = (Date.now() - t1) / 1000; if (s < 6) ok(`slabý signál (první čekání): appka naběhla za ${s.toFixed(1)} s`); else bad(`slabý signál: až za ${s.toFixed(1)} s`); },
      () => bad('slabý signál: appka nenaběhla do 12 s')
    );
    mode = 'up';
    await c.close();
  }

  // --- GPS uvnitř budovy ---
  async function gps(script) {
    const c = await b.newContext({ viewport: { width: 412, height: 860 }, locale: 'cs-CZ' });
    await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
    await c.addInitScript(script);
    const q = await c.newPage();
    await q.goto(URL0);
    await q.waitForTimeout(1500);
    const banner = (await q.textContent('#locationBanner')).trim();
    await c.close();
    return banner;
  }
  const indoor = await gps(() => {
    const pos = (t) => ({ coords: { latitude: 50.08, longitude: 14.42, accuracy: 20 }, timestamp: t });
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(ok, err) { setTimeout(() => ok(pos(Date.now())), 100); setTimeout(() => err({ code: 3 }), 400); return 1; },
      getCurrentPosition() {}, clearWatch() {},
    } });
  });
  if (!indoor) ok('GPS uvnitř: po první poloze se chyba přejde'); else bad('GPS uvnitř: ' + indoor);
  const remembered = await gps(() => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(ok, err) { setTimeout(() => err({ code: 3 }), 100); return 1; },
      getCurrentPosition(ok, err, o) { setTimeout(() => (o && o.maximumAge > 60000 ? ok({ coords: { latitude: 50.08, longitude: 14.42 }, timestamp: Date.now() - 5 * 60000 }) : err({ code: 2 })), 100); },
      clearWatch() {},
    } });
  });
  if (!remembered) ok('GPS uvnitř: bez polohy použije zapamatovanou'); else bad('GPS zapamatovaná: ' + remembered);
  const none = await gps(() => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(ok, err) { setTimeout(() => err({ code: 3 }), 100); return 1; },
      getCurrentPosition(ok, err) { setTimeout(() => err({ code: 3 }), 100); },
      clearWatch() {},
    } });
  });
  if (/nejde zjistit|can't/i.test(none)) ok('GPS bez polohy: appka to řekne'); else bad('GPS bez polohy: ' + none);
  finish(b);
})().catch((e) => { console.error(e); process.exit(1); });

async function finish(b) {
  await b.close();
  srv.close();
  sockets.forEach((s) => s.destroy());
  console.log(problems.length ? `\n${problems.length} problémů` : '\nVše OK');
  process.exit(problems.length ? 1 : 0);
}
