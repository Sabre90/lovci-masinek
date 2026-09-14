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

## Structure

- `index.html` — app shell
- `css/style.css` — styles
- `js/app.js` — app logic (tabs, catch flow, localStorage persistence, geolocation distance)
- `data/locations.json` — the location roster (19 real Czech locations, geographically spread across the country; some carry a `verifyNote` field flagging coordinates or facts that came from an approximate/single source and should be double-checked before relying on them)
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA install + offline support

## Next steps

- All 19 entries went through a verification pass (coordinates, operator, status) against current sources — 10 coordinate fixes and 2 operator changes were applied. Three entries still carry an unresolved `verifyNote`: `zubacka` (whether the cog mechanism is used by all trains or only ~60 special dates/year), `depo-turnov-kolej-klub` (coordinates from a single map listing, and which of two clubs runs what), `muzeum-kraslicke-drahy` (founding year not published anywhere found).
- Real geolocation-gated catching (currently tap-to-confirm from anywhere, by design, to test the game loop first).
- Manually-entered event calendar (e.g. "Parní sobota" dates).
- Later: sync across devices, LOCOMOTIF affiliate link, photo-based catching.
