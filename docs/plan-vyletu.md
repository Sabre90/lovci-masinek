# Plán výletu u míst

Karta místa má sbalenou sekci **Plán výletu** (js/app.js `tripHTML`). Ukazuje jen to, co je v datech:

| Pole v `data/locations.json` | Co to je |
|---|---|
| `tripHours` | otevírací doba lidskou řečí (krátce) |
| `tripParking` | parkování, jen když ho zdroj uvádí |
| `tripSource` | jedna konkrétní URL, odkud text je (povinné k textům výš) |
| `tripChecked` | datum ověření YYYY-MM-DD (povinné, po 400 dnech varování) |
| `train` | `{station, km}` z `tools/nearest-station.py`, nebo ručně `{station, note, source}` |

Anglické texty: `data/en.json` → `locations.<id>.tripHours / tripParking / trainNote`.

Pravidla:
- Nic nehádat. Když zdroj otevírací dobu nebo parkování neuvádí, pole vynech. Karta pak odkáže na web místa.
- `tripHours` jen zobrazuje. Kdy jde mašinku chytit, řídí dál `hours` (js/schedule.js).
- Nejbližší vlak: `python3 tools/nearest-station.py` (jízdní řády CIS JŘ v GTFS, vzdušnou čarou). Spusť po přidání nového místa. Ruční `train` se `source` nepřepisuje; použij ho, když stanice v zimním jízdním řádu chybí (sezónní linky) nebo zdroj radí jinou zastávku.
- Trasy (`stops`) ukazují místo vlaku zastávky, kde se dá nastoupit. Místa bez pevného bodu (parni-sobota, nostalgic) sekci nemají.
- Navigace autem: odkaz `https://mapy.com/fnc/v1/route?end=lon,lat` (dokumentace developer.mapy.com, Mapy.cz URL).
