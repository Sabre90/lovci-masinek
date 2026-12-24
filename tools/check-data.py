#!/usr/bin/env python3
"""Kontrola dat před vydáním: python3 tools/check-data.py

Chyby (exit 1): chybějící pole, duplicitní id, souřadnice mimo Česko,
neplatný status/rarity, akce odkazující na neexistující místo, špatné datum.
Chyby i ve formátu otevíracích dob (`hours`) a časů akcí (`time`, `endDate`).
Varování: vzácnost neodpovídá dostupnosti, prošlé akce, málo akcí na
příští čtvrtletí, dvě místa skoro na stejném bodě, otevírací doby ověřené
před víc než rokem, zdroj chybí nebo vede jen na úvodní stránku webu (odkaz
má mířit na konkrétní mašinku, muzeum nebo akci; vysvětlující text patří do
verifyNote). Plán výletu (`tripHours`, `tripParking`) musí mít `tripSource`
a `tripChecked`; `train` musí mít stanici a buď `km` (z tools/nearest-station.py),
nebo `source` (ručně ověřeno).

Lokomotivy (data/vehicles.json): chyby při chybějícím poli, neznámém druhu
nebo stavu, odkazu na neexistující místo, duplicitním id nebo čísle; akce
smí v `vehicles` uvádět jen existující lokomotivy. Varování: místa, kde
nebydlí žádná známá lokomotiva, lokomotivy bez místa i bez popisu, kde jsou.

Místa „jen na akci“ (eventOnly) bez budoucí akce: vypíše je a varuje u těch,
kde se další termín nehledal přes 4 týdny (`eventsChecked`), nebo kde poslední
akce (`lastEvent`) byla před víc než 13 měsíci (nejspíš skončila, zvaž `retired`).
"""
import datetime as dt
import json
import math
import pathlib
import re
import sys
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parent.parent
REQUIRED = ["id", "name", "code", "wheel", "built", "operator", "lat", "lon", "rarity", "status", "desc"]
STATUSES = {"permanent", "seasonal", "byArrangement", "eventOnly"}
RARITY_RULE = {"permanent": "common", "seasonal": "rare", "byArrangement": "rare", "eventOnly": "legendary"}
CZ = (48.55, 51.06, 12.09, 18.86)  # lat min/max, lon min/max

errors, warnings = [], []
TIME_RANGE = re.compile(r"^([01]\d|2[0-4]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d$")
TIME_ONE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
HOURS_KEYS = {"from", "to", "days", "holidays", "time", "closed"}


def mmdd_ok(v):
    try:
        dt.date.fromisoformat("2024-" + v)  # přestupný rok, ať projde i 02-29
        return True
    except (TypeError, ValueError):
        return False


def range_ok(t):
    if not isinstance(t, str) or not TIME_RANGE.match(t):
        return False
    a, b = t.split("-")
    return a < b


def check_hours(lid, l):
    hours = l.get("hours")
    if hours is None:
        return
    if not isinstance(hours, list) or not hours:
        errors.append(f"{lid}: 'hours' musí být neprázdný seznam pravidel")
        return
    if not l.get("hoursSource"):
        errors.append(f"{lid}: u 'hours' chybí 'hoursSource' (odkud doba je)")
    try:
        checked = dt.date.fromisoformat(l.get("hoursChecked", ""))
        if checked < dt.date.today() - dt.timedelta(days=400):
            warnings.append(f"{lid}: otevírací doba ověřena {checked}, je čas ji zkontrolovat")
    except (TypeError, ValueError):
        errors.append(f"{lid}: u 'hours' chybí nebo je špatně 'hoursChecked' (YYYY-MM-DD)")
    for i, r in enumerate(hours):
        where = f"{lid}: pravidlo {i + 1}"
        if not isinstance(r, dict):
            errors.append(f"{where} není objekt")
            continue
        for k in set(r) - HOURS_KEYS:
            errors.append(f"{where}: neznámé pole '{k}'")
        if not range_ok(r.get("time")):
            errors.append(f"{where}: 'time' musí být 'HH:MM-HH:MM' se začátkem před koncem, je '{r.get('time')}'")
        for k in ("from", "to"):
            if k in r and not mmdd_ok(r[k]):
                errors.append(f"{where}: '{k}' musí být 'MM-DD', je '{r[k]}'")
        if ("from" in r) != ("to" in r):
            errors.append(f"{where}: 'from' a 'to' patří k sobě")
        days = r.get("days")
        if days is not None and (not isinstance(days, list) or not days or any(d not in range(1, 8) for d in days)):
            errors.append(f"{where}: 'days' musí být seznam čísel 1 (po) až 7 (ne)")
        if "holidays" in r and not isinstance(r["holidays"], bool):
            errors.append(f"{where}: 'holidays' musí být true/false")
        for c in r.get("closed", []):
            if not mmdd_ok(c):
                errors.append(f"{where}: zavírací den '{c}' musí být 'MM-DD'")
generic_sources = []


def check_trip(lid, l):
    """Plán výletu: texty potřebují zdroj a datum ověření, vlak název stanice."""
    if l.get("tripHours") or l.get("tripParking"):
        if not l.get("tripSource"):
            errors.append(f"{lid}: u 'tripHours'/'tripParking' chybí 'tripSource' (odkud to je)")
        else:
            check_source(f"{lid} (plán výletu)", l["tripSource"])
        try:
            checked = dt.date.fromisoformat(l.get("tripChecked", ""))
            if checked < dt.date.today() - dt.timedelta(days=400):
                warnings.append(f"{lid}: plán výletu ověřen {checked}, je čas ho zkontrolovat")
        except (TypeError, ValueError):
            errors.append(f"{lid}: u plánu výletu chybí nebo je špatně 'tripChecked' (YYYY-MM-DD)")
    tr = l.get("train")
    if tr is None:
        return
    if not isinstance(tr, dict) or not isinstance(tr.get("station"), str) or not tr["station"]:
        errors.append(f"{lid}: 'train' musí mít 'station'")
    elif tr.get("source"):
        check_source(f"{lid} (vlak)", tr["source"])
    elif not isinstance(tr.get("km"), (int, float)):
        errors.append(f"{lid}: 'train' bez 'source' musí mít 'km' (spočítá tools/nearest-station.py)")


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
vehicles = json.loads((ROOT / "data/vehicles.json").read_text(encoding="utf-8"))
V_REQUIRED = ["id", "number", "kind", "state", "places", "desc", "source"]
V_KINDS = {"steam", "diesel", "electric", "railcar"}
V_STATES = {"operational", "repair", "static"}
V_KEYS = set(V_REQUIRED) | {"nickname", "built", "whereabouts", "verifyNote", "look"}  # look = obrázek, viz js/pictures.js

# kulisa za mašinkou na obrázku místa (nepovinné, jinak se pozná z názvu), viz js/pictures.js sceneFor
SCENES = {"museum", "depot", "mountains", "forest", "monument", "event", "hills"}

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
    if "retired" in l and l["retired"] is not True:
        errors.append(f"{lid}: 'retired' smí být jen true (vyřazené místo zůstane kvůli razítkům v albu, ale v appce se nenabízí)")
    if "touring" in l and (l["touring"] is not True or l.get("status") != "eventOnly" or l.get("stops")):
        errors.append(f"{lid}: 'touring' (putovní akce) smí být jen true, jen u eventOnly a bez 'stops'")
    if "scene" in l and l["scene"] not in SCENES:
        errors.append(f"{lid}: neznámá kulisa 'scene' {l['scene']!r} (povolené: {', '.join(sorted(SCENES))}; viz js/pictures.js)")
    if l.get("status") not in STATUSES:
        errors.append(f"{lid}: neplatný status '{l.get('status')}'")
    elif l.get("rarity") != RARITY_RULE[l["status"]]:
        warnings.append(f"{lid}: vzácnost '{l.get('rarity')}' neodpovídá dostupnosti '{l['status']}' (čekáno '{RARITY_RULE[l['status']]}')")
    check_hours(lid, l)
    check_trip(lid, l)
    check_source(lid, l.get("source"))
    for s in l.get("stops", []):
        if not in_cz(s.get("lat"), s.get("lon")):
            errors.append(f"{lid}: zastávka '{s.get('name')}' mimo Česko")

for i, a in enumerate(locs):
    for b in locs[i + 1:]:
        if in_cz(a["lat"], a["lon"]) and in_cz(b["lat"], b["lon"]) and km((a["lat"], a["lon"]), (b["lat"], b["lon"])) < 0.05:
            warnings.append(f"{a['id']} a {b['id']} jsou od sebe méně než 50 m")

vids, vnums = set(), set()
homes = set()
for v in vehicles:
    vid = v.get("id", "?")
    for k in V_REQUIRED:
        if v.get(k) in (None, "") and k != "places":
            errors.append(f"lokomotiva {vid}: chybí pole '{k}'")
    for k in set(v) - V_KEYS:
        errors.append(f"lokomotiva {vid}: neznámé pole '{k}'")
    if not re.match(r"^[a-z0-9-]+$", vid):
        errors.append(f"lokomotiva {vid}: id smí mít jen malá písmena bez diakritiky, číslice a pomlčky")
    if vid in vids:
        errors.append(f"lokomotiva {vid}: duplicitní id")
    vids.add(vid)
    num = (v.get("number") or "").replace(" ", "").lower()
    if num in vnums:
        errors.append(f"lokomotiva {vid}: číslo '{v.get('number')}' už v seznamu je")
    vnums.add(num)
    if v.get("kind") not in V_KINDS:
        errors.append(f"lokomotiva {vid}: neplatný druh '{v.get('kind')}' (steam, diesel, electric, railcar)")
    if v.get("state") not in V_STATES:
        errors.append(f"lokomotiva {vid}: neplatný stav '{v.get('state')}' (operational, repair, static)")
    places = v.get("places")
    if not isinstance(places, list):
        errors.append(f"lokomotiva {vid}: 'places' musí být seznam id míst (může být prázdný)")
        places = []
    for p in places:
        if p not in ids:
            errors.append(f"lokomotiva {vid}: místo '{p}' neexistuje")
        homes.add(p)
    if not places and not v.get("whereabouts"):
        warnings.append(f"lokomotiva {vid}: nemá místo ani 'whereabouts' (kde asi je)")
    check_source(f"lokomotiva {vid}", v.get("source"))

retired = {l["id"] for l in locs if l.get("retired")}
for e in events:
    if e.get("locationId") in retired:
        errors.append(f"akce {e.get('id')}: místo '{e.get('locationId')}' je vyřazené (retired)")
    for x in e.get("vehicles", []):
        if x not in vids:
            errors.append(f"akce {e.get('id')}: lokomotiva '{x}' neexistuje v vehicles.json")

no_vehicles = [l["id"] for l in locs if l["id"] not in homes and not l.get("retired")]
if no_vehicles:
    warnings.append(f"{len(no_vehicles)} míst zatím nemá žádnou známou lokomotivu: " + ", ".join(no_vehicles))

# Místa „jen na akci“ bez běžící nebo budoucí akce: appka je dá dozadu a nabídne
# jiný výlet, ale někdo musí hlídat, jestli akce neskončila nadobro.
EVENTS_RECHECK_DAYS = 28
EVENTS_GONE_DAYS = 400


def opt_date(lid, l, key):
    if key not in l:
        return None
    try:
        return dt.date.fromisoformat(l[key])
    except (TypeError, ValueError):
        errors.append(f"{lid}: '{key}' musí být YYYY-MM-DD, je '{l[key]}'")
        return None


today_iso = dt.date.today().isoformat()
with_event = {e.get("locationId") for e in events if str(e.get("endDate") or e.get("date") or "") >= today_iso}
dormant, to_check, maybe_gone = [], [], []
for l in locs:
    lid = l.get("id", "?")
    checked, last = opt_date(lid, l, "eventsChecked"), opt_date(lid, l, "lastEvent")
    if l.get("status") != "eventOnly" or l.get("retired") or l.get("hours") or lid in with_event:
        continue
    dormant.append(lid)
    if not checked or (dt.date.today() - checked).days > EVENTS_RECHECK_DAYS:
        to_check.append(lid)
    if last and (dt.date.today() - last).days > EVENTS_GONE_DAYS:
        maybe_gone.append(f"{lid} (naposledy {last})")
if to_check:
    warnings.append(f"{len(to_check)} míst „jen na akci“ nemá budoucí akci a termín se nehledal přes {EVENTS_RECHECK_DAYS} dní (najdi termín, nebo zapiš eventsChecked): " + ", ".join(to_check))
if maybe_gone:
    warnings.append(f"{len(maybe_gone)} míst „jen na akci“ je přes 13 měsíců bez akce, nejspíš skončila (ověř a zvaž retired): " + ", ".join(maybe_gone))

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
    home = next((l for l in locs if l.get("id") == e.get("locationId")), None)
    if home and in_cz(e.get("lat"), e.get("lon")) and not e.get("place"):
        if all(km((p["lat"], p["lon"]), (e["lat"], e["lon"])) > 1 for p in [home] + home.get("stops", [])):
            errors.append(f"akce {eid}: koná se jinde než obvykle (přes 1 km od místa i zastávek), chybí 'place' (kde to je)")
    if home and home.get("touring") and not (e.get("place") and "lat" in e):
        errors.append(f"akce {eid}: '{home['id']}' je putovní akce, musí mít 'place' a 'lat'/'lon'")
    if "place" in e and (not isinstance(e["place"], str) or not e["place"].strip() or "lat" not in e):
        errors.append(f"akce {eid}: 'place' musí být text a patří k němu 'lat'/'lon'")
    if "time" in e and not (range_ok(e["time"]) or (isinstance(e["time"], str) and TIME_ONE.match(e["time"]))):
        errors.append(f"akce {eid}: 'time' musí být 'HH:MM' nebo 'HH:MM-HH:MM', je '{e['time']}'")
    if "endDate" in e:
        try:
            if dt.date.fromisoformat(e["endDate"]) < d:
                errors.append(f"akce {eid}: 'endDate' je před 'date'")
        except (TypeError, ValueError):
            errors.append(f"akce {eid}: špatné 'endDate' '{e.get('endDate')}'")
    end = dt.date.fromisoformat(e["endDate"]) if isinstance(e.get("endDate"), str) and re.match(r"^\d{4}-\d{2}-\d{2}$", e["endDate"]) else d
    if end < today:
        past += 1
    elif d <= today + dt.timedelta(days=92):
        upcoming_quarter += 1

if past:
    warnings.append(f"{past} akcí už proběhlo (můžou zůstat, appka je skryje, ale zvaž úklid)")
if upcoming_quarter < 3:
    warnings.append(f"na příští 3 měsíce jsou jen {upcoming_quarter} akce — čas doplnit kalendář")

# Den poslední kontroly kalendáře, appka ho ukazuje v jízdním řádu.
try:
    checked = dt.date.fromisoformat(json.loads((ROOT / "data/updated.json").read_text(encoding="utf-8"))["checked"])
    # o den dopředu nevadí: CI běží v UTC, úloha v pražském čase
    if checked > today + dt.timedelta(days=1):
        errors.append(f"data/updated.json: 'checked' {checked} je v budoucnosti")
    elif (today - checked).days > 8:
        warnings.append(f"kalendář se naposledy kontroloval {checked} (data/updated.json)")
except (OSError, ValueError, KeyError, TypeError) as ex:
    errors.append(f"data/updated.json: chybí nebo má špatné 'checked' (YYYY-MM-DD): {ex}")

if generic_sources:
    warnings.append(f"{len(generic_sources)} zdrojů vede jen na úvodní stránku webu: " + ", ".join(generic_sources))

# Anglické texty k datům (data/en.json): co chybí, appka ukáže česky.
en_path = ROOT / "data" / "en.json"
if en_path.exists():
    en = json.loads(en_path.read_text(encoding="utf-8"))
    no_en = [l["id"] for l in locs if l.get("desc") and not en.get("locations", {}).get(l["id"], {}).get("desc")]
    no_en += [v["id"] for v in vehicles if v.get("desc") and not en.get("vehicles", {}).get(v["id"], {}).get("desc")]
    no_en += [v["id"] for v in vehicles if v.get("whereabouts") and not en.get("vehicles", {}).get(v["id"], {}).get("whereabouts")]
    no_en += [e["id"] for e in events if e.get("title") and not en.get("events", {}).get(e["id"], {}).get("title")]
    if no_en:
        warnings.append(f"{len(no_en)} míst, lokomotiv nebo akcí nemá anglický text v data/en.json: " + ", ".join(no_en))

with_hours = sum(1 for l in locs if l.get("hours"))
print(f"Místa: {len(locs)} (s ověřenou dobou: {with_hours}), lokomotivy: {len(vehicles)}, akce: {len(events)} (s ohlášenými lokomotivami: {sum(1 for e in events if e.get('vehicles'))}), akce v příštích 3 měsících: {upcoming_quarter}")
print(f"Místa „jen na akci“ bez budoucí akce: {len(dormant)}" + (" (" + ", ".join(dormant) + ")" if dormant else ""))
for w in warnings:
    print("VAROVÁNÍ:", w)
for e in errors:
    print("CHYBA:", e)
sys.exit(1 if errors else 0)
