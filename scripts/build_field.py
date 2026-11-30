#!/usr/bin/env python3
"""Bake a simplified Sea-Tac field drawing from OpenStreetMap.

The site ships the generated data/field.json so it can run offline.
Regenerate with:

  python3 scripts/build_field.py

Pass --base, --extra, and --coast to reuse Overpass responses already on disk.
"""

from __future__ import annotations

import argparse
import json
import math
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "field.json"

USER_AGENT = "tinysea/0.1 (personal sea-tac field drawing; OSM attribution)"

BASE_QUERY = """
[out:json][timeout:60];
(
  way["aeroway"="runway"](47.42,-122.35,47.48,-122.28);
  way["aeroway"="terminal"](47.435,-122.325,47.465,-122.295);
  way["building"="terminal"](47.435,-122.325,47.465,-122.295);
  way["aeroway"="taxiway"](47.43,-122.33,47.47,-122.30);
  way["railway"="light_rail"](47.41,-122.33,47.50,-122.27);
);
out geom;
"""

EXTRA_QUERY = """
[out:json][timeout:60];
(
  way["aeroway"="apron"](47.43,-122.33,47.47,-122.295);
  way["aeroway"="aerodrome"](47.42,-122.34,47.48,-122.28);
  way["natural"="water"](47.40,-122.40,47.52,-122.26);
  way["highway"="motorway"](47.40,-122.36,47.52,-122.24);
  way["highway"="trunk"](47.42,-122.34,47.48,-122.26);
);
out geom;
"""

COAST_QUERY = """
[out:json][timeout:60];
way["natural"="coastline"](47.40,-122.42,47.52,-122.33);
out geom;
"""

ROAD_NAMES = {
    "I 5",
    "SR 518",
    "SR 99",
    "Airport Expressway",
    "Arrivals Drive",
    "Departure Drive",
    "Departures Drive",
    "Seattle-Tacoma Airport Departures",
}

TERMINAL_NAMES = {
    "Sea-Tac Airport Main Terminal": "Main Terminal",
    "Sea-Tac Airport North Satellite": "North Satellite",
    "Sea-Tac Airport South Satellite": "South Satellite",
    "International Arrivals Facility": "Arrivals",
    "International Arrivals Facility Pedestrian Walkway": "Arrivals walkway",
}


def fetch(query: str) -> dict:
    data = urllib.parse.urlencode({"data": query}).encode()
    req = urllib.request.Request(
        "https://overpass-api.de/api/interpreter",
        data=data,
        headers={"User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=90) as res:
        return json.load(res)


def load(path: str | None, query: str) -> dict:
    if path:
        return json.loads(Path(path).read_text())
    return fetch(query)


def xy_from(origin: tuple[float, float], lat: float, lon: float) -> tuple[float, float]:
    x = (lon - origin[1]) * 111320 * math.cos(math.radians(origin[0]))
    y = (lat - origin[0]) * 110540
    return x, y


def dist_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    dy = (a[0] - b[0]) * 110540
    dx = (a[1] - b[1]) * 111320 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)


def perp_m(p, a, b) -> float:
    ax, ay = 0.0, 0.0
    cos = math.cos(math.radians(a[0]))
    px = (p[1] - a[1]) * 111320 * cos
    py = (p[0] - a[0]) * 110540
    bx = (b[1] - a[1]) * 111320 * cos
    by = (b[0] - a[0]) * 110540
    mag = math.hypot(bx, by)
    if mag < 0.01:
        return math.hypot(px, py)
    return abs(px * by - py * bx) / mag


def rdp(pts: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    if len(pts) < 3:
        return pts
    end = len(pts) - 1
    best_i = -1
    best = -1.0
    for i in range(1, end):
        d = perp_m(pts[i], pts[0], pts[end])
        if d > best:
            best = d
            best_i = i
    if best > tol and best_i > 0:
        left = rdp(pts[: best_i + 1], tol)
        right = rdp(pts[best_i:], tol)
        return left[:-1] + right
    return [pts[0], pts[end]]


def coords_of(el: dict) -> list[tuple[float, float]]:
    geom = el.get("geometry") or []
    return [(p["lat"], p["lon"]) for p in geom]


def is_closed(pts: list[tuple[float, float]]) -> bool:
    return len(pts) >= 4 and dist_m(pts[0], pts[-1]) < 3


def simplify(pts: list[tuple[float, float]], tol: float, ring: bool) -> list[list[float]]:
    if len(pts) < 2:
        return []
    work = list(pts)
    closed = ring and is_closed(work)
    if closed:
        work = work[:-1]
    simple = rdp(work, tol) if len(work) > 2 else work
    if closed and simple:
        if dist_m(simple[0], simple[-1]) > 1:
            simple = simple + [simple[0]]
    return [[round(lat, 5), round(lon, 5)] for lat, lon in simple]


def length_m(pts: list[tuple[float, float]]) -> float:
    return sum(dist_m(a, b) for a, b in zip(pts, pts[1:]))


def ring_area(pts: list[tuple[float, float]]) -> float:
    if len(pts) < 4:
        return 0.0
    origin = pts[0]
    acc = 0.0
    xy = [xy_from(origin, lat, lon) for lat, lon in pts]
    for (x1, y1), (x2, y2) in zip(xy, xy[1:]):
        acc += x1 * y2 - x2 * y1
    return abs(acc) / 2


def centroid(pts: list[tuple[float, float]]) -> list[float]:
    lat = sum(p[0] for p in pts) / len(pts)
    lon = sum(p[1] for p in pts) / len(pts)
    return [round(lat, 5), round(lon, 5)]


def centerline(pts: list[tuple[float, float]]) -> tuple[list[float], list[float], float]:
    """Major axis of a runway polygon, returned south-to-north with width in meters."""
    work = pts[:-1] if is_closed(pts) else pts
    lat0 = sum(p[0] for p in work) / len(work)
    lon0 = sum(p[1] for p in work) / len(work)
    xs, ys = [], []
    for lat, lon in work:
        x, y = xy_from((lat0, lon0), lat, lon)
        xs.append(x)
        ys.append(y)
    n = len(xs)
    sxx = sum(x * x for x in xs) / n
    syy = sum(y * y for y in ys) / n
    sxy = sum(x * y for x, y in zip(xs, ys)) / n
    angle = 0.5 * math.atan2(2 * sxy, sxx - syy)
    dx, dy = math.cos(angle), math.sin(angle)
    major = [x * dx + y * dy for x, y in zip(xs, ys)]
    minor = [-x * dy + y * dx for x, y in zip(xs, ys)]
    p0, p1 = min(major), max(major)
    width = max(minor) - min(minor)

    def point(proj: float) -> list[float]:
        east = proj * dx
        north = proj * dy
        lat = lat0 + north / 110540
        lon = lon0 + east / (111320 * math.cos(math.radians(lat0)))
        return [round(lat, 5), round(lon, 5)]

    a, b = point(p0), point(p1)
    if a[0] > b[0]:
        a, b = b, a
    return a, b, round(width, 1)


def clip_bbox(pts, south, west, north, east):
    return [p for p in pts if south <= p[0] <= north and west <= p[1] <= east]


def runway_record(el: dict) -> dict | None:
    tags = el.get("tags") or {}
    ref = tags.get("ref") or ""
    if "/" not in ref:
        return None
    pts = coords_of(el)
    if len(pts) < 2:
        return None
    south, north, width = centerline(pts)
    north_name, south_name = ref.split("/", 1)
    # OSM refs are like 16L/34R: the first designator is the north (south-facing) end.
    length = dist_m(tuple(south), tuple(north))
    poly = simplify(pts, 4, ring=True) if is_closed(pts) else None
    return {
        "id": ref,
        "northName": north_name,
        "southName": south_name,
        "north": north,
        "south": south,
        "widthM": width if width > 20 else 46,
        "lengthM": round(length),
        "polygon": poly,
    }


def stitch(lines: list[list[tuple[float, float]]], gap: float) -> list[list[tuple[float, float]]]:
    unused = [list(line) for line in lines if len(line) >= 2]
    chains = []
    while unused:
        chain = unused.pop(0)
        grew = True
        while grew:
            grew = False
            for i, line in enumerate(unused):
                if dist_m(chain[-1], line[0]) <= gap:
                    chain.extend(line[1:])
                elif dist_m(chain[-1], line[-1]) <= gap:
                    chain.extend(list(reversed(line))[1:])
                elif dist_m(chain[0], line[-1]) <= gap:
                    chain = line[:-1] + chain
                elif dist_m(chain[0], line[0]) <= gap:
                    chain = list(reversed(line))[1:] + chain
                else:
                    continue
                unused.pop(i)
                grew = True
                break
        chains.append(chain)
    return chains


def sound_polygon(coast: dict) -> list[list[float]]:
    lines = []
    for el in coast.get("elements", []):
        pts = coords_of(el)
        if len(pts) < 4:
            continue
        mid_lat = sum(p[0] for p in pts) / len(pts)
        mid_lon = sum(p[1] for p in pts) / len(pts)
        # Eastern shore of the Sound, west of the airport, not Vashon and not inland.
        if 47.405 <= mid_lat <= 47.51 and -122.39 <= mid_lon <= -122.34:
            lines.append(pts)
    if not lines:
        return []
    chains = stitch(lines, 400)
    chain = max(chains, key=length_m)
    if chain[0][0] > chain[-1][0]:
        chain = list(reversed(chain))
    simple = rdp(chain, 80)
    west = -122.42
    poly = [[round(lat, 5), round(lon, 5)] for lat, lon in simple]
    poly.append([poly[-1][0], west])
    poly.append([poly[0][0], west])
    poly.append(poly[0])
    return poly


def build(base: dict, extra: dict, coast: dict) -> dict:
    runways = []
    taxiways = []
    terminals = []
    rail = []
    for el in base.get("elements", []):
        tags = el.get("tags") or {}
        if tags.get("aeroway") == "runway":
            rec = runway_record(el)
            if rec:
                runways.append(rec)
        elif tags.get("aeroway") == "taxiway":
            pts = coords_of(el)
            if length_m(pts) < 40:
                continue
            line = simplify(pts, 8, ring=False)
            if len(line) >= 2:
                taxiways.append(line)
        elif tags.get("aeroway") == "terminal" or tags.get("building") == "terminal":
            name = tags.get("name") or ""
            label = TERMINAL_NAMES.get(name)
            pts = coords_of(el)
            if not label or ring_area(pts) < 800:
                continue
            ring = simplify(pts, 5, ring=True)
            if len(ring) >= 4:
                terminals.append({"name": label, "ring": ring, "at": centroid(pts)})
        elif tags.get("railway") == "light_rail":
            pts = coords_of(el)
            clipped = [p for p in pts if 47.415 <= p[0] <= 47.485 and -122.325 <= p[1] <= -122.285]
            if len(clipped) < 2 or length_m(clipped) < 80:
                continue
            line = simplify(clipped, 18, ring=False)
            if len(line) >= 2:
                rail.append(line)

    aprons = []
    lakes = []
    roads = []
    aerodrome = None
    for el in extra.get("elements", []):
        tags = el.get("tags") or {}
        kind = tags.get("aeroway") or tags.get("natural") or tags.get("highway")
        pts = coords_of(el)
        if kind == "apron":
            if ring_area(pts) < 4000:
                continue
            ring = simplify(pts, 8, ring=True)
            if len(ring) >= 4:
                aprons.append(ring)
        elif kind == "aerodrome" and tags.get("name", "").startswith("Seattle-Tacoma"):
            ring = simplify(pts, 15, ring=True)
            if len(ring) >= 4:
                aerodrome = ring
        elif kind == "water":
            area = ring_area(pts)
            name = tags.get("name") or ""
            mid_lat = sum(p[0] for p in pts) / len(pts) if pts else 0
            mid_lon = sum(p[1] for p in pts) / len(pts) if pts else 0
            keep_name = name in {"Angle Lake", "Bow Lake", "Lake Burien"}
            in_bowl = 47.41 <= mid_lat <= 47.49 and -122.36 <= mid_lon <= -122.28
            if area > 20000 and in_bowl and (keep_name or area > 60000):
                ring = simplify(pts, 18, ring=True)
                if len(ring) >= 4:
                    lakes.append({"name": name, "ring": ring, "at": centroid(pts)})
        elif kind in {"motorway", "trunk"}:
            name = tags.get("name") or tags.get("ref") or ""
            if name not in ROAD_NAMES:
                continue
            clipped = [p for p in pts if 47.40 <= p[0] <= 47.50 and -122.35 <= p[1] <= -122.26]
            if len(clipped) < 2 or length_m(clipped) < 180:
                continue
            line = simplify(clipped, 22, ring=False)
            if len(line) >= 2:
                roads.append({"name": name, "line": line})

    runways.sort(key=lambda r: r["north"][1])
    places = [
        {"name": "SeaTac", "at": [47.4445, -122.2925]},
        {"name": "Burien", "at": [47.4704, -122.3465]},
        {"name": "Boeing Field", "at": [47.529, -122.302]},
        {"name": "1 Line", "at": [47.4452, -122.2966], "kind": "rail"},
    ]
    for lake in lakes:
        if lake["name"] == "Angle Lake":
            places.append({"name": "Angle Lake", "at": lake["at"]})

    return {
        "name": "Seattle-Tacoma International",
        "iata": "SEA",
        "icao": "KSEA",
        "elevationFt": 432,
        "center": [47.449, -122.3088],
        "generatedFrom": "OpenStreetMap, via the Overpass API",
        "aerodrome": aerodrome,
        "sound": sound_polygon(coast),
        "lakes": lakes,
        "roads": roads,
        "aprons": aprons,
        "taxiways": taxiways,
        "runways": runways,
        "terminals": terminals,
        "rail": rail,
        "places": places,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base")
    parser.add_argument("--extra")
    parser.add_argument("--coast")
    args = parser.parse_args()
    field = build(load(args.base, BASE_QUERY), load(args.extra, EXTRA_QUERY), load(args.coast, COAST_QUERY))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(field, separators=(",", ":")))
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
    print(f"runways {[r['id'] for r in field['runways']]}")
    print(f"taxiways {len(field['taxiways'])} aprons {len(field['aprons'])} terminals {[t['name'] for t in field['terminals']]}")
    print(f"lakes {[l['name'] for l in field['lakes']]} roads {len(field['roads'])} rail {len(field['rail'])} sound {len(field['sound'])}")


if __name__ == "__main__":
    main()
