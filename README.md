# Lovci mašinek

(Pracovní název projektu byl „Vindobona“. Ten nese i skutečný spoj Railjet Berlín–Praha–Vídeň, proto se appka jmenuje Lovci mašinek. Interní klíče jako `vindobona_v1` v localStorage zůstávají, aby se neztratily uložené sbírky.)

"Pokémon GO for historic trains" — a real-world explore-and-collect app for heritage locomotives in the Czech Republic, aimed at families.

## Pravidla dat (od 12. 12. 2026)

- **Vzácnost se neurčuje ručně**, plyne z dostupnosti: `permanent` = běžná, `seasonal` a `byArrangement` = vzácná, `eventOnly` = legendární. `tools/check-data.py` hlásí, když to nesedí.
- **Tratě mají zastávky.** Výletní vlaky (rychlíky, motoráčky, úzkokolejky) mají pole `stops` se seznamem stanic. Chytit je jde do 300 m od kterékoli z nich, nejen na konečné. Souřadnice stanic jsou z veřejných jízdních řádů CIS JŘ (GTFS export v repozitáři tangero/jizdni-rady-czech-republic).
- **Kontrola před vydáním:** `python3 tools/check-data.py`. Běží i automaticky na GitHubu při každém pushi a pull requestu.

## Kalendář akcí: čtvrtletní aktualizace

Pořadatelé nevydávají termíny jednou za rok, ale průběžně, takže kalendář se doplňuje každé čtvrtletí (1. ledna, dubna, července a října):

1. Projdou se zdroje: [ČD nostalgické vlaky](https://www.cd.cz/cs/e-shop/nostalgicke-vlaky/default.htm), [KŽC kalendář](https://kzc.cz/), [Hravé stroje – kalendář parních vlaků](https://www.hravestroje.cz/kalendar-dopravnich-akci/kalendar-parnich-vlaku/) a weby spolků z `locations.json`.
2. Do `data/events.json` se přidají akce na příštích zhruba 6 měsíců (každá se zdrojem), prošlé akce se smažou.
3. `tools/check-data.py` musí projít a hlásí, když na příští 3 měsíce zbývají méně než 3 akce.
4. Změna jde jako pull request, po sloučení se appka sama nasadí.

Tohle dělá automatická čtvrtletní úloha v Claude, výsledek je pull request ke schválení.

## Instalace do telefonu

Appka běží z GitHub Pages (HTTPS je pro instalaci PWA nutné). V telefonu otevřít adresu v Safari / Chrome a zvolit „Přidat na plochu“.

## Status

No build step — plain HTML/CSS/JS served as a static PWA. Collection data lives in the browser's `localStorage`. Optional: a parent can sign in (Google, e-mail, Apple, Seznam) and the album is mirrored to Firebase Firestore and synced across devices — see [docs/prihlaseni.md](docs/prihlaseni.md). Without `js/cloud-config.js` filled in, the app behaves exactly as before.

## Run it locally

Needs a local static server (not `file://`, so `fetch()` and the service worker work):

```
python3 -m http.server 8000
```

Then open http://localhost:8000

**If you already have a tab open from a previous session and it shows stale data (old location count, etc.)**: a normal reload won't pick up code/data changes in an already-running tab — a static PWA's JS only fetches data once at startup. Close and reopen the tab (or hard-refresh) once; the service worker is now network-first (see `sw.js`), so after that one reload, every subsequent normal reload will always show current data.

### Testing geolocation gating without traveling

Catching now requires being within 300m of a location's real coordinates (`CATCH_RADIUS_KM` in `js/app.js`). To test this locally without visiting all the sites, override the device position via query params, e.g. to simulate standing at the NTM Praha entrance:

```
http://localhost:8000/?lat=50.0976&lon=14.4248
```

### PWA install / offline — what's actually verified vs. not

Verified programmatically: `manifest.webmanifest` has every required field and all three icon sizes (192, 512, maskable) load; every file `sw.js` precaches (HTML, CSS, JS, both data files, all 4 icons) returns 200; `sw.js` has no syntax errors.

**Not yet verified: a real install on a phone.** One real constraint to know about — `navigator.serviceWorker.register()` only works in a "secure context" (HTTPS, or `localhost`/`127.0.0.1`). Opening the app on your phone via the LAN address (`http://192.168.1.x:8000`) is plain HTTP, so most mobile browsers will silently refuse to register the service worker there — "Add to Home Screen" will still create an icon, but without the offline caching or a proper installed-app experience. Full PWA behavior needs either `http://localhost:8000` on the same machine (works, but not useful for a phone) or a real HTTPS deployment. Keep this in mind before concluding "it doesn't work" during LAN testing — it's this constraint, not a bug.

### Editing data/locations.json and data/events.json without hand-editing JSON

Open `admin.html` (e.g. http://localhost:8000/admin.html) — a standalone local tool, not linked from the main app (families never see it). It's a searchable list + edit form for both files, with the same validation the app itself needs (duplicate ids, missing required fields, invalid `status`/`rarity` values, out-of-Czech-Republic coordinates, events pointing at a location id that doesn't exist).

In Chrome or Edge, "Otevřít locations.json"/"Otevřít events.json" opens the real file via the File System Access API, and "Uložit … →" writes straight back to it — no copy-paste, no manual file replacement. In other browsers (no File System Access API support) it still works for viewing/editing, but saving downloads a new file you'd need to move into `data/` yourself.

## Structure

- `index.html` — app shell
- `css/style.css` — styles
- `js/app.js` — app logic (tabs, catch flow, localStorage persistence, geolocation distance)
- `js/cloud.js`, `js/cloud-config.js` — optional parent sign-in + album sync via Firebase (loaded only when configured)
- `firestore.rules` — Firestore security rules (each account reads/writes only `albums/{its uid}`)
- `tools/seznam-worker/` — Cloudflare Worker that turns a Seznam OAuth code into a Firebase custom token
- `admin.html` — standalone local editor for locations.json/events.json (see above) — not part of the shipped family-facing app, not precached by the service worker
- `data/locations.json` — the location roster (75 real Czech locations: museums, preservation-society depots, narrow-gauge/heritage lines, regular seasonal heritage-train services, and static monument locomotives, geographically spread across all 14 regions, verified against current sources)
- `data/events.json` — real, dated upcoming events (Sept–Dec 2026), linked to whichever location actually matches; drives the Kalendář tab and each location's "Nejbližší termíny"
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA install + offline support

## Current state

- **Real-world validation**: the local build was tried with Tomas's kid and the core "explore → catch → collect" loop held attention — the actual checkpoint the whole project plan was building toward.
- **Locations**: 75 total, grown across five research passes (19 → 42 → 66 → 67 → 75). The last batch came from a genuinely authoritative source instead of web search: KŽC Doprava's own official 2026 timetable PDF (kzc.cz/download/kalendar_2026.pdf), text-extracted with `pypdf` in an isolated venv (no PDF tooling existed on the system before this). That single document yielded 8 new real, regularly-running heritage services (Pražský/Rakovnický/Kokořínský/Kralovický/Lužickohorský rychlík, Posázavský/Podřipský/Mochovský motoráček) and confirmed two already-added entries (Kamenický motoráček ≡ `senovska-lokalka-kamenicky-senov`, Podkrušnohorský motoráček ≡ `kozi-draha-decin-telnice-krupka` — good independent cross-validation). 29 entries carry an open `verifyNote` — mostly route-type services anchored on a station, or access/season caveats, rather than doubt about existence. Still approximate: Depo Turnov, Depo Praha-Vršovice, Nymburk monument loco. Naming gotcha: `posazavsky-motoracek`, `posazavsky-pacifik`, and `depo-benesov-festival-parnich-lokomotiv` are three genuinely different things that all have "Posázav-" in the name — flagged explicitly in the first one's `verifyNote`. `kokorinsky-rychlik`'s operator PDF says 2026 is its last season — recheck before 2027.
- Realistic total for Czech heritage-rail sites is likely 80-100 now that regular seasonal services (not just museums/monuments) are in scope — 75 is a strong sample, not a claim of completeness.
- **Catching**: geolocation-gated to 300m, live via `watchPosition`, with full keyboard support (Enter/Space activate every custom card, not just click/tap — see `bindActivate()` in `js/app.js`). `catchTarget()` treats a location's home coordinates as just one candidate among any upcoming dated events with their own coordinates, and gates against whichever is nearest — this covers both generic no-fixed-site placeholders (`parni-sobota`, `nostalgic`) and a normal location's locomotive making a real guest appearance elsewhere.
- **Calendar**: 13 real events populated manually from cd.cz / hravestroje.cz / kzc.cz / organizer sites — no scraping/automation, re-check and re-populate by hand each season. Each event card shows a "zdroj ↗" link to its source when available.
- **Content-accuracy policy**: when an event's exact locomotive isn't confirmed by an authoritative source, describe it generically rather than naming a specific serial number that might not show up.
- **PWA**: manifest/icons/service-worker validated programmatically (see "PWA install / offline" above); a real phone install is still unverified, and LAN-over-HTTP won't register the service worker at all (secure-context requirement) — documented so that doesn't get mistaken for a bug.

## Next steps

- Keep `data/events.json` topped up manually as dates pass or new ones are announced (nothing auto-expires or auto-fetches — by design, per the local-first/manual-first approach).
- ~~Lightweight local admin UI~~ — done, see `admin.html` above.
- A handful of leads were left unchased when a research pass ran out of search budget (see individual `verifyNote`s and the git history of the location-expansion commits for specifics) — worth another pass if pushing toward full completeness matters.
- A real phone install/offline test is still owed — needs either `localhost` on that phone somehow or an actual HTTPS deployment to be conclusive.
- Later, once there's real usage to justify it: sync across devices (would need a backend — currently deliberately out of scope), LOCOMOTIF affiliate link, photo-based catching (built once already, reverted — see git history — waiting on a backend so per-user API keys aren't needed).
