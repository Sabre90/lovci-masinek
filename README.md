# Vindobona

"Pokémon GO for historic trains" — a real-world explore-and-collect app for heritage locomotives in the Czech Republic, aimed at families.

## Status

Local-only prototype. No backend, no build step — plain HTML/CSS/JS served as a static PWA. Collection data lives in the browser's `localStorage` (per-device, not synced).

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

## Structure

- `index.html` — app shell
- `css/style.css` — styles
- `js/app.js` — app logic (tabs, catch flow, localStorage persistence, geolocation distance)
- `data/locations.json` — the location roster (66 real Czech locations: museums, preservation-society depots, narrow-gauge/heritage lines, and static monument locomotives, geographically spread across all 14 regions, verified against current sources)
- `data/events.json` — real, dated upcoming events (Sept–Dec 2026), linked to whichever location actually matches; drives the Kalendář tab and each location's "Nejbližší termíny"
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA install + offline support

## Current state

- **Real-world validation**: the local build was tried with Tomas's kid and the core "explore → catch → collect" loop held attention — the actual checkpoint the whole project plan was building toward.
- **Locations**: 66 total, grown in three research passes (19 → 42 → 66), the last one deliberately systematic — Czech Wikipedia category pages plus railway-enthusiast databases (vlaky.net, zelpage.cz) rather than one-off search, to get as close to complete as practical. 23 entries carry an open `verifyNote` — mostly "coordinates are town/station-level approximate, not independently geocoded" rather than anything doubtful about the place's existence. A few worth knowing about specifically: `depo-benesov-festival-parnich-lokomotiv` is a different real thing from `posazavsky-pacifik` despite similar branding; `elinka-tabor-bechyne`'s 2026 season is over and 2027 dates aren't announced yet; `lokomotiva-bufan-krnov` may have been relocated away from its listed spot (conflicting 2026 source, unconfirmed).
- Realistic total for Czech heritage-rail sites (counting every small club/depot and static monument) is likely 70-100, so 66 is close but still not a claim of completeness — small Facebook-only clubs in some regions (e.g. Karlovarský mining-railway heritage) remain genuinely hard to find via web search.
- **Catching**: geolocation-gated to 300m, live via `watchPosition`. `catchTarget()` in `js/app.js` treats a location's home coordinates as just one candidate among any upcoming dated events with their own coordinates, and gates against whichever is nearest — this covers both generic no-fixed-site placeholders (`parni-sobota`, `nostalgic`) and a normal location's locomotive making a real guest appearance elsewhere (e.g. traveling to a festival in another city). One event (`Svařákový vlak`) still has no coordinates because its route changes every year.
- **Calendar**: 10 real events populated manually from cd.cz / hravestroje.cz / organizer sites — no scraping/automation, re-check and re-populate by hand each season. Each event card shows a "zdroj ↗" link to its source when available.
- **Content-accuracy policy**: when an event's exact locomotive isn't confirmed by an authoritative source, describe it generically ("veterans from the X collection") rather than naming a specific serial number that might not show up — real heritage-rail operators substitute equipment often (breakdowns, maintenance).

## Next steps

- Keep `data/events.json` topped up manually as dates pass or new ones are announced (nothing auto-expires or auto-fetches — by design, per the local-first/manual-first approach).
- Consider a lightweight local admin UI for editing locations/events instead of hand-editing JSON, if that becomes the bottleneck.
- A handful of leads were left unchased when a research pass ran out of search budget (see individual `verifyNote`s and the git history of the location-expansion commits for specifics) — worth another pass if pushing toward full completeness matters.
- Later, once there's real usage to justify it: sync across devices (would need a backend — currently deliberately out of scope), LOCOMOTIF affiliate link, photo-based catching.
