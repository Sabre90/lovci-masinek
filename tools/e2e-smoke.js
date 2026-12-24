// Projde celou appku v prohlížeči (Playwright): všechny záložky, okna všech míst a mašinek,
// album, chycení bez fotky i s fotkou, záložka po obnovení, zámek pozadí pod oknem (kolečko i prst).
// Velikosti: PC, menší PC, tablet, telefon na výšku i na šířku, iPhone. Spuštění:
//   npm i -g playwright && npx playwright install chromium
//   node tools/e2e-smoke.js . /tmp/shots     (ONLY=pc,phone pro výběr velikostí)
// Vypíše seznam problémů; screenshoty uloží do zadané složky.
// Smoke test celé appky: všechny záložky, všechna okna, chycení, ve 4 velikostech.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2]; const out = process.argv[3] || '/tmp/e2e/shots'; fs.mkdirSync(out, { recursive: true });
const MIME = { '.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); }).listen(8766);
const problems = [];
// Zmáčknuté řádky: text řádku (název, termín) užší než 120 px = řádky ve sloupcích, na které není místo.
const SQUEEZED = (sel) => { const r = []; document.querySelectorAll(sel + ' .row .row-main').forEach(e => { const w = e.getBoundingClientRect().width; if (w && w < 120) r.push(Math.round(w)); }); return r; };
function bad(ctx, msg) { problems.push(ctx + ': ' + msg); }
const CONFIGS = [
  { name: 'pc', opts: { viewport: { width: 1440, height: 900 } } },
  { name: 'pc-small', opts: { viewport: { width: 1280, height: 720 } } },
  { name: 'tablet', opts: { ...devices['iPad Mini'] } },
  { name: 'phone', opts: { ...devices['Pixel 7'] } },
  { name: 'phone-land', opts: { ...devices['Pixel 7 landscape'] } },
  { name: 'iphone', opts: { ...devices['iPhone 13'] } },
];
const only = process.env.ONLY;
(async () => {
  const b = await chromium.launch();
  for (const cfg of CONFIGS) {
    if (only && !only.split(',').includes(cfg.name)) continue;
    for (const variant of (cfg.name === 'pc' ? ['cs-light', 'en-dark'] : ['cs-light'])) {
      const C = cfg.name + '/' + variant;
      const ctx = await b.newContext({ ...cfg.opts, locale: 'cs-CZ', timezoneId: 'Europe/Prague', permissions: ['geolocation'], geolocation: { latitude: 50.08, longitude: 14.42 } });
      const [lang, theme] = variant.split('-');
      await ctx.addInitScript(([lang, theme]) => { if (!localStorage.getItem('_init')) { localStorage.setItem('_init', '1'); localStorage.setItem('vindobona_lang', lang); localStorage.setItem('vindobona_theme', theme); } }, [lang, theme]);
      const p = await ctx.newPage();
      await p.clock.install({ time: new Date('2026-07-11T11:00:00+02:00') });
      await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
      p.on('pageerror', e => bad(C, 'JS chyba: ' + e.message));
      p.on('console', m => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|ERR_FAILED/.test(m.text())) bad(C, 'console: ' + m.text().slice(0, 200)); });
      await p.goto('http://localhost:8766/'); await p.waitForTimeout(1200);
      const W = () => p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
      const tabs = ['explore', 'map', 'collection', 'calendar', 'settings'];
      for (const tab of tabs) {
        await p.click(`nav.tabbar button[data-tab="${tab}"]`); await p.waitForTimeout(400);
        const w = await W(); if (w.sw > w.iw + 1) bad(C, `záložka ${tab}: vodorovné přetečení ${w.sw}>${w.iw}`);
        // prvky přesahující vpravo
        const over = await p.evaluate(() => { const iw = innerWidth; const r = []; document.querySelectorAll('.panel.active *').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && b.right > iw + 2 && getComputedStyle(e).position !== 'fixed' && !e.closest('.chips') && !e.closest('.map-box') && !e.closest('.scene')) r.push((e.className||e.tagName)+':'+Math.round(b.right)); }); return r.slice(0, 5); });
        if (over.length) bad(C, `záložka ${tab}: prvky za okrajem ${over.join(', ')}`);
        const sq = await p.evaluate(`(${SQUEEZED})('.panel.active')`); if (sq.length) bad(C, `záložka ${tab}: zmáčknuté řádky (${sq.join(', ')} px)`);
        if (tab === 'settings') await p.evaluate(() => document.querySelectorAll('details.set-more').forEach(d => d.open = true));
        await p.screenshot({ path: `${out}/${cfg.name}-${variant}-${tab}.png`, fullPage: true });
        if (tab === 'calendar') {
          // Měsíce: otevřený jen první, druhý jde rozbalit a zůstane tak i po přepnutí záložky.
          const months = () => p.$$eval('#calendarArea details.tt-month', l => l.map(d => d.open));
          const m = await months();
          if (!m[0] || m.slice(1).some(Boolean)) bad(C, 'kalendář: na začátku má být otevřený jen první měsíc: ' + m);
          if (m.length > 1) {
            await p.click('#calendarArea details.tt-month:nth-of-type(2) > summary'); await p.waitForTimeout(100);
            if (!(await p.isVisible('#calendarArea details.tt-month:nth-of-type(2) .tt-row'))) bad(C, 'kalendář: měsíc nejde rozbalit');
            await p.click('nav.tabbar button[data-tab="settings"]'); await p.click('nav.tabbar button[data-tab="calendar"]');
            if (!(await months())[1]) bad(C, 'kalendář: rozbalený měsíc se po přepnutí záložky zavřel');
          }
        }
      }
      // Všechna místa: otevřít okno, zkontrolovat, že je vidět a pozadí se nehýbe.
      await p.click('nav.tabbar button[data-tab="explore"]');
      const locIds = await p.evaluate(() => LM_APP.locations().map(l => l.id));
      let n = 0;
      for (const id of locIds) {
        await p.evaluate(() => window.scrollTo(0, 200));
        const y0 = await p.evaluate(() => scrollY);
        await p.evaluate(id => LM_APP.openSheet(id), id); await p.waitForTimeout(n++ < 2 ? 350 : 60);
        const st = await p.evaluate(() => { const s = document.getElementById('sheet'); const r = s.getBoundingClientRect(); const t = document.getElementById('sheetTitle');
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, ih: innerHeight, iw: innerWidth, title: t && t.textContent, sw: s.scrollWidth, cw: s.clientWidth, lock: getComputedStyle(document.documentElement).overflowY }; });
        if (!st.title) bad(C, `místo ${id}: okno bez nadpisu`);
        if (st.left < -1 || st.right > st.iw + 1) bad(C, `místo ${id}: okno mimo obrazovku vodorovně`);
        if (n <= 2 && (st.top < -1 || st.bottom > st.ih + 1)) bad(C, `místo ${id}: okno mimo obrazovku svisle ${Math.round(st.top)}..${Math.round(st.bottom)} / ${st.ih}`);
        if (st.sw > st.cw + 1) bad(C, `místo ${id}: obsah okna přetéká do šířky`);
        if (st.lock !== 'hidden') bad(C, `místo ${id}: pozadí není zamčené`);
        if (n <= 3 && !cfg.opts.hasTouch) {
          await p.mouse.move(st.left + 30, (st.top + st.bottom) / 2); await p.mouse.wheel(0, 2000); await p.waitForTimeout(120);
          await p.mouse.move(5, st.ih / 2); await p.mouse.wheel(0, 2000); await p.waitForTimeout(120);
          const y1 = await p.evaluate(() => scrollY); if (y1 !== y0) bad(C, `místo ${id}: kolečko posunulo pozadí ${y0}->${y1}`);
          const sc = await p.evaluate(() => { const s = document.getElementById('sheet'); return { st: s.scrollTop, max: s.scrollHeight - s.clientHeight }; });
          if (sc.max > 5 && sc.st < Math.min(sc.max, 50)) bad(C, `místo ${id}: okno se kolečkem neposunulo (${sc.st}/${sc.max})`);
        }
        if (n <= 3 && cfg.opts.hasTouch) {
          // prst táhne po okně: pozadí stát, okno jet
          const cdp = await ctx.newCDPSession(p);
          const x = (st.left + st.right) / 2, yA = Math.min(st.bottom - 40, st.ih - 40), yB = Math.max(st.top + 60, 80);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: yA }] });
          for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: yA - (yA - yB) * i / 10 }] }); await p.waitForTimeout(16); }
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await p.waitForTimeout(300);
          const y1 = await p.evaluate(() => scrollY); if (y1 !== y0) bad(C, `místo ${id}: prst posunul pozadí ${y0}->${y1}`);
          const sc = await p.evaluate(() => { const s = document.getElementById('sheet'); return { st: s.scrollTop, max: s.scrollHeight - s.clientHeight }; });
          if (sc.max > 30 && sc.st < 20) bad(C, `místo ${id}: okno se prstem neposunulo (${sc.st}/${sc.max})`);
          await cdp.detach();
        }
        if (n === 1) await p.screenshot({ path: `${out}/${cfg.name}-${variant}-sheet-place.png` });
        // každou mašinku v místě
        const vids = await p.$$eval('#sheetContent .vrow', a => a.map(e => e.getAttribute('data-vid')));
        for (const vid of vids.slice(0, 50)) {
          await p.evaluate(id => LM_APP.openSheet(id), id); await p.waitForTimeout(30);
          const row = await p.$(`#sheetContent .vrow[data-vid="${vid}"]`); if (!row) { bad(C, `místo ${id}: řádek ${vid} zmizel`); continue; }
          await row.click(); await p.waitForTimeout(60);
          const ok = await p.evaluate(() => { const t = document.getElementById('sheetTitle'); const s = document.getElementById('sheet'); return { t: t && t.textContent, back: !!document.getElementById('sheetBackBtn'), sw: s.scrollWidth, cw: s.clientWidth }; });
          if (!ok.t) bad(C, `mašinka ${vid}: okno bez nadpisu`);
          if (!ok.back) bad(C, `mašinka ${vid}: chybí tlačítko zpět`);
          if (ok.sw > ok.cw + 1) bad(C, `mašinka ${vid}: obsah okna přetéká do šířky`);
          const sq = await p.evaluate(`(${SQUEEZED})('#sheetContent')`); if (sq.length) bad(C, `mašinka ${vid}: zmáčknuté řádky míst (${sq.join(', ')} px)`);
          if (n === 1 && vid === vids[0]) await p.screenshot({ path: `${out}/${cfg.name}-${variant}-sheet-vehicle.png` });
        }
        await p.keyboard.press('Escape'); await p.waitForTimeout(30);
        const after = await p.evaluate(() => ({ open: document.getElementById('sheet').classList.contains('show'), lock: document.documentElement.classList.contains('sheet-open'), y: scrollY }));
        if (after.open || after.lock) bad(C, `místo ${id}: Escape nezavřel okno / nechal zámek`);
        if (after.y !== y0) bad(C, `místo ${id}: po zavření jiná pozice stránky ${y0}->${after.y}`);
      }
      // zavření křížkem a kliknutím vedle
      await p.evaluate(id => LM_APP.openSheet(id), locIds[0]); await p.waitForTimeout(300);
      await p.click('#sheetClose'); await p.waitForTimeout(300);
      if (await p.evaluate(() => document.documentElement.classList.contains('sheet-open'))) bad(C, 'křížek nechal zámek');
      await p.evaluate(id => LM_APP.openSheet(id), locIds[0]); await p.waitForTimeout(300);
      await p.mouse.click(3, 8); await p.waitForTimeout(300);
      if (await p.evaluate(() => document.getElementById('sheet').classList.contains('show'))) { bad(C, 'klik vedle okno nezavřel'); await p.keyboard.press('Escape'); }

      // Album: sady, odznaky, zážitky
      await p.click('nav.tabbar button[data-tab="collection"]'); await p.waitForTimeout(300);
      for (const sel of ['[data-set]', '[data-moment]', '[data-vid]']) {
        const cnt = await p.$$eval('#panel-collection ' + sel, a => a.length);
        for (let i = 0; i < Math.min(cnt, 12); i++) {
          const els = await p.$$('#panel-collection ' + sel); if (!els[i]) break;
          if (!(await els[i].isVisible())) continue;
          await els[i].click(); await p.waitForTimeout(80);
          const open = await p.evaluate(() => document.getElementById('sheet').classList.contains('show'));
          if (!open) bad(C, `album ${sel} #${i}: okno se neotevřelo`);
          else { const sw = await p.evaluate(() => { const s = document.getElementById('sheet'); return s.scrollWidth - s.clientWidth; }); if (sw > 1) bad(C, `album ${sel} #${i}: přetéká`); }
          if (i === 0) await p.screenshot({ path: `${out}/${cfg.name}-${variant}-album-${sel.replace(/\W/g, '')}.png` });
          await p.keyboard.press('Escape'); await p.waitForTimeout(40);
        }
      }
      // Chycení: najít místo, kde teď jde lovit, a postavit se tam.
      const target = await p.evaluate(() => { for (const l of LM_APP.locations()) { const v = LM_APP.vehiclesAt(l); const st = LM_APP.catchState(l); if (st.open && v.length && l.lat) return { id: l.id, lat: l.lat, lon: l.lon }; } return null; });
      if (!target) bad(C, 'nenašlo se otevřené místo v sobotu 11:00');
      else {
        await ctx.setGeolocation({ latitude: target.lat, longitude: target.lon }); await p.waitForTimeout(1500);
        await p.click('nav.tabbar button[data-tab="explore"]'); await p.waitForTimeout(300);
        await p.screenshot({ path: `${out}/${cfg.name}-${variant}-explore-at-place.png`, fullPage: true });
        const before = await p.textContent('#progressCount');
        await p.evaluate(id => LM_APP.openSheet(id), target.id); await p.waitForTimeout(300);
        await p.click('#sheetContent .vrow'); await p.waitForTimeout(300);
        if (!(await p.$('#catchNoPhotoBtn'))) bad(C, `chycení: v detailu mašinky chybí „Chytit bez fotky“ (${target.id})`);
        else {
          await p.click('#catchNoPhotoBtn'); await p.waitForTimeout(2500);
          await p.screenshot({ path: `${out}/${cfg.name}-${variant}-after-catch.png` });
          const after = await p.textContent('#progressCount');
          if (after === before) bad(C, `chycení bez fotky: počet se nezměnil (${before})`);
          const done = await p.evaluate(() => document.getElementById('sheet').classList.contains('show'));
          if (!done) bad(C, 'po chycení se neotevřelo okno Hotovo');
          // s fotkou: druhá mašinka
          await p.evaluate(id => LM_APP.openSheet(id), target.id); await p.waitForTimeout(300);
          const rows = await p.$$('#sheetContent .vrow');
          if (rows.length > 1) {
            await rows[1].click(); await p.waitForTimeout(300);
            const btn = await p.$('#catchBtn');
            if (btn) {
              const [fc] = await Promise.all([p.waitForEvent('filechooser'), btn.click()]);
              await fc.setFiles(path.join(root, 'icons', fs.readdirSync(path.join(root, 'icons')).find(f => f.endsWith('.png'))));
              await p.waitForTimeout(2500);
              const a2 = await p.textContent('#progressCount');
              if (a2 === after) bad(C, 'chycení s fotkou: počet se nezměnil');
            } else bad(C, 'chybí tlačítko Chytit s fotkou');
          }
          await p.keyboard.press('Escape');
          // album po reloadu
          await p.reload(); await p.waitForTimeout(1200);
          const r = await p.textContent('#progressCount'); if (r === before) bad(C, 'po obnovení stránky album prázdné');
          await p.click('nav.tabbar button[data-tab="collection"]'); await p.waitForTimeout(400);
          await p.screenshot({ path: `${out}/${cfg.name}-${variant}-album-after.png`, fullPage: true });
        }
      }
      // Záložka po obnovení stránky
      await p.click('nav.tabbar button[data-tab="calendar"]'); await p.reload(); await p.waitForTimeout(1200);
      const sel = await p.getAttribute('nav.tabbar button[aria-selected="true"]', 'data-tab');
      if (sel !== 'calendar') bad(C, 'po obnovení stránky jiná záložka: ' + sel);
      if (!(await p.isVisible('#panel-calendar'))) bad(C, 'po obnovení není vidět panel kalendáře');
      // Nastavení: přepínače vzhledu
      await p.click('nav.tabbar button[data-tab="settings"]'); await p.waitForTimeout(200);
      for (const btn of await p.$$('#themeSwitch button')) { await btn.click(); await p.waitForTimeout(80); }
      await ctx.close();
      console.log('hotovo', C);
    }
  }
  await b.close(); srv.close();
  console.log('\nPROBLÉMY (' + problems.length + '):'); [...new Set(problems)].forEach(x => console.log(' - ' + x));
})();
