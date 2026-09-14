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
- `data/locations.json` — the location roster (6 illustrative Czech locations so far — not yet a complete/verified list)
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA install + offline support

## Next steps

- Expand `data/locations.json` to ~15–20 verified real locations (name, coordinates, description, status, source).
- Real geolocation-gated catching (currently tap-to-confirm from anywhere, by design, to test the game loop first).
- Manually-entered event calendar (e.g. "Parní sobota" dates).
- Later: sync across devices, LOCOMOTIF affiliate link, photo-based catching.
