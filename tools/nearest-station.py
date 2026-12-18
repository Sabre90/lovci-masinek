#!/usr/bin/env python3
"""Doplní k místům nejbližší železniční zastávku: python3 tools/nearest-station.py

Zdroj: jízdní řády CIS JŘ v GTFS (github.com/tangero/jizdni-rady-czech-republic,
data/regional). Bere jen zastávky, kde staví vlak (route_type 2) aspoň
MIN_TRIPS spojů, aby nevyšla třeba nákladní nebo autovlaková stanice.
Vzdálenost je vzdušnou čarou v km.

Přeskočí: trasy (mají `stops`, nastupuje se rovnou do vlaku), místa
bez pevného bodu (NO_FIXED_PLACE) a místa s ručně zadaným `train`
(mají `train.source`). Ručně se zadává, když stanice v GTFS chybí,
třeba sezónní linka, která v zimním jízdním řádu nejezdí.

GTFS se stáhne do /tmp/lm-gtfs (asi 6 MB), jen pokud tam ještě není.
"""
import csv
import gzip
import json
import math
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = "https://raw.githubusercontent.com/tangero/jizdni-rady-czech-republic/main/data/regional/"
CACHE = pathlib.Path("/tmp/lm-gtfs")
FILES = ["stops.txt", "routes.txt", "trips.txt", "stop_times.txt.gz"]
MIN_TRIPS = 6
NO_FIXED_PLACE = {"parni-sobota", "nostalgic"}


def fetch():
    CACHE.mkdir(exist_ok=True)
    for f in FILES:
        p = CACHE / f
        if not p.exists():
            urllib.request.urlretrieve(BASE + f, p)


def rail_stops():
    rail = {r["route_id"] for r in csv.DictReader(open(CACHE / "routes.txt", encoding="utf-8")) if r["route_type"] == "2"}
    trips = {t["trip_id"] for t in csv.DictReader(open(CACHE / "trips.txt", encoding="utf-8")) if t["route_id"] in rail}
    count = {}
    with gzip.open(CACHE / "stop_times.txt.gz", "rt", encoding="utf-8") as fh:
        for s in csv.DictReader(fh):
            if s["trip_id"] in trips:
                count[s["stop_id"]] = count.get(s["stop_id"], 0) + 1
    out = []
    for s in csv.DictReader(open(CACHE / "stops.txt", encoding="utf-8")):
        if count.get(s["stop_id"], 0) >= MIN_TRIPS and s["stop_lat"] and "autovlak" not in s["stop_name"]:
            out.append((s["stop_name"], float(s["stop_lat"]), float(s["stop_lon"])))
    return out


def km(a, b, c, d):
    r = math.radians
    x = r(d - b) * math.cos(r((a + c) / 2))
    y = r(c - a)
    return 6371 * math.hypot(x, y)


def main():
    fetch()
    stops = rail_stops()
    path = ROOT / "data" / "locations.json"
    locs = json.loads(path.read_text(encoding="utf-8"))
    changed = 0
    for l in locs:
        if l.get("stops") or l["id"] in NO_FIXED_PLACE or (l.get("train") or {}).get("source"):
            continue
        dist, name = min((km(l["lat"], l["lon"], la, lo), n) for n, la, lo in stops)
        new = {"station": name, "km": round(dist, 1)}
        if l.get("train") != new:
            l["train"] = new
            changed += 1
    path.write_text(json.dumps(locs, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{changed} míst změněno, {len(stops)} železničních zastávek")


if __name__ == "__main__":
    main()
