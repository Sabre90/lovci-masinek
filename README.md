# Vindobona

"Pokémon GO for historic trains" — a real-world explore-and-collect app for heritage locomotives in the Czech Republic, aimed at families.

## Status

Local-only prototype. No backend, no build step — plain HTML/CSS/JS served as a static PWA. Collection data lives in the browser's `localStorage` (per-device, not synced). One optional exception to "no backend": if a viewer enters their own Anthropic API key (stored only in their browser), photo-based catch verification calls the Anthropic API directly from the client — see "Photo recognition" below.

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
- `data/locations.json` — the location roster (67 real Czech locations: museums, preservation-society depots, narrow-gauge/heritage lines, and static monument locomotives, geographically spread across all 14 regions, verified against current sources)
- `data/events.json` — real, dated upcoming events (Sept–Dec 2026), linked to whichever location actually matches; drives the Kalendář tab and each location's "Nejbližší termíny"
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA install + offline support

## Current state

- **Real-world validation**: the local build was tried with Tomas's kid and the core "explore → catch → collect" loop held attention — the actual checkpoint the whole project plan was building toward.
- **Locations**: 67 total, grown across four research passes (19 → 42 → 66 → 67), each digging deeper — Czech Wikipedia category pages, railway-enthusiast databases (vlaky.net, zelpage.cz), and finally a targeted cleanup pass resolving specific open questions (confirmed `lokomotiva-bufan-krnov` is correctly listed — it spent 2014-2021 away for restoration in Kněževsy but returned to its Krnov pedestal; confirmed Karlovarský kraj's mining-railway heritage genuinely doesn't survive anywhere accessible beyond what's already listed, including one steam monument that was dismantled and lost track of after a failed 1995 restoration attempt). 23 entries carry an open `verifyNote` — mostly "coordinates are town/station-level approximate, not independently geocoded" rather than anything doubtful about the place's existence. `depo-benesov-festival-parnich-lokomotiv` (renamed "Festival parních lokomotiv (Depo Benešov)" for findability) is a different real thing from `posazavsky-pacifik` despite similar branding; `elinka-tabor-bechyne`'s 2026 season is over and 2027 dates aren't announced yet.
- Realistic total for Czech heritage-rail sites (counting every small club/depot and static monument) is likely 70-90 now that the easier-to-find Karlovarský gap has been ruled out rather than just left open — 67 is close, not a claim of completeness. What's left is mostly genuinely obscure (unconfirmed monuments like a possibly-removed one in Jablunkov, clubs only reachable via Facebook).
- **Catching**: geolocation-gated to 300m, live via `watchPosition`. `catchTarget()` in `js/app.js` treats a location's home coordinates as just one candidate among any upcoming dated events with their own coordinates, and gates against whichever is nearest — this covers both generic no-fixed-site placeholders (`parni-sobota`, `nostalgic`) and a normal location's locomotive making a real guest appearance elsewhere (e.g. traveling to a festival in another city). One event (`Svařákový vlak`) still has no coordinates because its route changes every year.
- **Calendar**: 10 real events populated manually from cd.cz / hravestroje.cz / organizer sites — no scraping/automation, re-check and re-populate by hand each season. Each event card shows a "zdroj ↗" link to its source when available.
- **Content-accuracy policy**: when an event's exact locomotive isn't confirmed by an authoritative source, describe it generically ("veterans from the X collection") rather than naming a specific serial number that might not show up — real heritage-rail operators substitute equipment often (breakdowns, maintenance).
- **Photo recognition (opt-in)**: set an Anthropic API key in the "O aplikaci" tab and the catch button becomes "📷 Vyfotit a chytit" — it opens the device camera, sends the photo straight from the browser to Claude (`claude-haiku-4-5-20251001`, model in `RECOGNIZE_MODEL` in `js/app.js`) with the location's name/code/description as context, and asks for a loose ANO/NE sanity check ("does this photo plausibly show a historic train/locomotive matching this place" — not strict per-serial-number identification). A match auto-catches; an unsure/failed result always offers a manual "Přesto přidat do sbírky" fallback, so a wrong or unreachable AI call never blocks a real catch. GPS proximity is still the actual gate — the photo step is an added layer, not a replacement. No key set → behaves exactly as before (pure GPS). The key lives only in that browser's `localStorage` and is sent directly to `api.anthropic.com`; the app has no server to route it through or log it.

## Next steps

- Keep `data/events.json` topped up manually as dates pass or new ones are announced (nothing auto-expires or auto-fetches — by design, per the local-first/manual-first approach).
- Consider a lightweight local admin UI for editing locations/events instead of hand-editing JSON, if that becomes the bottleneck.
- A handful of leads were left unchased when a research pass ran out of search budget (see individual `verifyNote`s and the git history of the location-expansion commits for specifics) — worth another pass if pushing toward full completeness matters.
- Photo recognition currently only sanity-checks "is this plausibly a historic train here" — it doesn't try to distinguish which specific locomotive at a multi-locomotive event (e.g. a festival) someone photographed. Extending that would mean either scoped-down candidate matching per location or a proper per-locomotive dataset — deliberately not attempted yet.
- Later, once there's real usage to justify it: sync across devices (would need a backend — currently deliberately out of scope), LOCOMOTIF affiliate link.
