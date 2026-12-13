#!/usr/bin/env python3
"""Kontrola dat před vydáním: python3 tools/check-data.py

Chyby (exit 1): chybějící pole, duplicitní id, souřadnice mimo Česko,
neplatný status/rarity, akce odkazující na neexistující místo, špatné datum.
Varování: vzácnost neodpovídá dostupnosti, prošlé akce, málo akcí na
příští čtvrtletí, dvě místa skoro na stejném bodě, zdroj chybí nebo vede
jen na úvodní stránku webu (odkaz má mířit na konkrétní mašinku, muzeum
nebo akci; vysvětlující text patří do verifyNote).
"""
import datetime as dt
import json
import math
import pathlib
import sys
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parent.parent
REQUIRED = ["id", "name", "code", "wheel", "built", "operator", "lat", "lon", "rarity", "status", "desc"]
STATUSES = {"permanent", "seasonal", "byArrangement", "eventOnly"}
RARITY_RULE = {"permanent": "common", "seasonal": "rare", "byArrangement": "rare", "eventOnly": "legendary"}
CZ = (48.55, 51.06, 12.09, 18.86)  # lat min/max, lon min/max

errors, warnings = [], []
generic_sources = []


def check_source(label, src):
    """Zdroj musí být jedna URL konkrétní stránky, ne jen doména."""
    if not src:
        warnings.append(f"{label}: chybí zdroj")
        return
    if not src.startswith(("https://", "http://")) or " " in src:
        errors.append(f"{label}: zdroj musí být samotná URL (poznámky patří do verifyNote): '{src[:60]}'")
        return
    u = urlparse(src)
    if u.path.strip("/") in ("", "index.php", "index.html", "uvod", "uvodni-stranka") and not u.query and not u.fragment:
        generic_sources.append(label)


def in_cz(lat, lon):
    return isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and CZ[0] <= lat <= CZ[1] and CZ[2] <= lon <= CZ[3]


def km(a, b):
    r = 6371
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


locs = json.loads((ROOT / "data/locations.json").read_text(encoding="utf-8"))
events = json.loads((ROOT / "data/events.json").read_text(encoding="utf-8"))

ids = set()
for l in locs:
    lid = l.get("id", "?")
    for k in REQUIRED:
        if l.get(k) in (None, ""):
            errors.append(f"{lid}: chybí pole '{k}'")
    if lid in ids:
        errors.append(f"{lid}: duplicitní id")
    ids.add(lid)
    if not in_cz(l.get("lat"), l.get("lon")):
        errors.append(f"{lid}: souřadnice mimo Česko ({l.get('lat')}, {l.get('lon')})")
    if l.get("status") not in STATUSES:
        errors.append(f"{lid}: neplatný status '{l.get('status')}'")
    elif l.get("rarity") != RARITY_RULE[l["status"]]:
        warnings.append(f"{lid}: vzácnost '{l.get('rarity')}' neodpovídá dostupnosti '{l['status']}' (čekáno '{RARITY_RULE[l['status']]}')")
    check_source(lid, l.get("source"))
    for s in l.get("stops", []):
        if not in_cz(s.get("lat"), s.get("lon")):
            errors.append(f"{lid}: zastávka '{s.get('name')}' mimo Česko")

for i, a in enumerate(locs):
    for b in locs[i + 1:]:
        if in_cz(a["lat"], a["lon"]) and in_cz(b["lat"], b["lon"]) and km((a["lat"], a["lon"]), (b["lat"], b["lon"])) < 0.05:
            warnings.append(f"{a['id']} a {b['id']} jsou od sebe méně než 50 m")

today = dt.date.today()
upcoming_quarter = 0
past = 0
for e in events:
    eid = e.get("id", "?")
    check_source(f"akce {eid}", e.get("source"))
    if e.get("locationId") not in ids:
        errors.append(f"akce {eid}: místo '{e.get('locationId')}' neexistuje")
    try:
        d = dt.date.fromisoformat(e.get("date", ""))
    except ValueError:
        errors.append(f"akce {eid}: špatné datum '{e.get('date')}'")
        continue
    if "lat" in e and not in_cz(e.get("lat"), e.get("lon")):
        errors.append(f"akce {eid}: souřadnice mimo Česko")
    if d < today:
        past += 1
    elif d <= today + dt.timedelta(days=92):
        upcoming_quarter += 1

if past:
    warnings.append(f"{past} akcí už proběhlo (můžou zůstat, appka je skryje, ale zvaž úklid)")
if upcoming_quarter < 3:
    warnings.append(f"na příští 3 měsíce jsou jen {upcoming_quarter} akce — čas doplnit kalendář")

if generic_sources:
    warnings.append(f"{len(generic_sources)} zdrojů vede jen na úvodní stránku webu: " + ", ".join(generic_sources))

print(f"Místa: {len(locs)}, akce: {len(events)}, akce v příštích 3 měsících: {upcoming_quarter}")
for w in warnings:
    print("VAROVÁNÍ:", w)
for e in errors:
    print("CHYBA:", e)
sys.exit(1 if errors else 0)
