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

### Testing geolocation gating without traveling

Catching now requires being within 300m of a location's real coordinates (`CATCH_RADIUS_KM` in `js/app.js`). To test this locally without visiting all the sites, override the device position via query params, e.g. to simulate standing at the NTM Praha entrance:

```
http://localhost:8000/?lat=50.0976&lon=14.4248
```

## Structure

- `index.html` — app shell
- `css/style.css` — styles
- `js/app.js` — app logic (tabs, catch flow, localStorage persistence, geolocation distance)
- `data/locations.json` — the location roster (42 real Czech locations: museums, preservation-society depots, narrow-gauge/heritage lines, and static monument locomotives, geographically spread across all 14 regions, verified against current sources)
- `data/events.json` — real, dated upcoming events (Sept–Dec 2026), linked to whichever location actually matches; drives the Kalendář tab and each location's "Nejbližší termíny"
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA install + offline support

## Current state

- **Real-world validation**: the local build was tried with Tomas's kid and the core "explore → catch → collect" loop held attention — the actual checkpoint the whole project plan was building toward.
- **Locations**: 42 total, grown from an initial 19 in two research batches covering the regions we didn't have yet (Pardubický and Zlínský kraj went from zero entries to their first). 12 entries carry an open `verifyNote` — mostly "coordinates are town/station-level approximate, not independently geocoded" rather than anything doubtful about the place's existence. Two worth knowing about specifically: `depo-benesov-festival-parnich-lokomotiv` is a different real thing from `posazavsky-pacifik` despite the similar branding (different operator, different site) — flagged in its own note to avoid confusion; `elinka-tabor-bechyne`'s 2026 season is over and 2027 dates aren't announced yet.
- Realistic total for Czech heritage-rail sites (counting every small club/depot and static monument) is likely 50-100+, so 42 is a strong sample, not a claim of completeness.
- **Catching**: geolocation-gated to 300m, live via `watchPosition`. For event-only locations without one fixed site (`parni-sobota`, `nostalgic`), gating uses the nearest upcoming event's own coordinates instead of a placeholder point — see `catchTarget()` in `js/app.js`. One event (`Svařákový vlak`) still has no coordinates because its route changes every year.
- **Calendar**: 10 real events populated manually from cd.cz / hravestroje.cz / organizer sites — no scraping/automation, re-check and re-populate by hand each season.

## Next steps

- Keep `data/events.json` topped up manually as dates pass or new ones are announced (nothing auto-expires or auto-fetches — by design, per the local-first/manual-first approach).
- Consider a lightweight local admin UI for editing locations/events instead of hand-editing JSON, if that becomes the bottleneck.
- Later, once there's real usage to justify it: sync across devices (would need a backend — currently deliberately out of scope), LOCOMOTIF affiliate link, photo-based catching.
