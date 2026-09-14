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

- Verify the entries in `data/locations.json` carrying a `verifyNote` (approximate coordinates or an unconfirmed detail): `jhmd-uzkokolejka` (current operating scope after 2022 insolvency), `muzeum-frydlantske-drahy`, `depo-turnov-kolej-klub`, `imc-plzen-nezvestice`, `muzeum-kraslicke-drahy` (founding year), `kpkv-brno-depo` (exact depot address).
- Real geolocation-gated catching (currently tap-to-confirm from anywhere, by design, to test the game loop first).
- Manually-entered event calendar (e.g. "Parní sobota" dates).
- Later: sync across devices, LOCOMOTIF affiliate link, photo-based catching.
