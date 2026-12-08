"""Neighborhoods, matching areas ("hubs") and the sample stops for a night."""
import json
import math
import random
from pathlib import Path

DATA = Path(__file__).parent / "data"
_geo = json.loads((DATA / "neighborhoods.json").read_text())
HUBS = _geo["hubs"]
NEIGHBORHOODS = _geo["neighborhoods"]
HOOD_BY_NAME = {n["name"]: n for n in NEIGHBORHOODS}
STOPS = json.loads((DATA / "stops.json").read_text())

NYC_BOX = (40.49, 40.92, -74.27, -73.68)  # south, north, west, east
NEARBY_KM = 4.5  # hubs closer than this count as "neighboring areas"

# Cuisines that usually work for a strict diet. Shown with "check the menu".
DIET_CUISINES = {
    "vegetarian": {"Indian", "Vegetarian", "Vegan", "Mediterranean", "Middle Eastern",
                   "Thai", "Greek", "Turkish", "Pakistani", "Bangladeshi", "Southeast Asian"},
    "vegan": {"Vegan", "Vegetarian", "Indian", "Middle Eastern", "Thai", "Southeast Asian"},
    "kosher": {"Jewish/Kosher"},
    "halal": {"Middle Eastern", "Pakistani", "Bangladeshi", "Turkish", "Mediterranean", "African"},
}


def km(a_lat, a_lng, b_lat, b_lng):
    dy = (a_lat - b_lat) * 111.0
    dx = (a_lng - b_lng) * 111.0 * math.cos(math.radians(40.7))
    return math.hypot(dx, dy)


def walk_minutes(a, b):
    # 4.8 km/h, plus 30% because streets are not straight lines
    return max(1, round(km(a["lat"], a["lng"], b["lat"], b["lng"]) * 1.3 / 4.8 * 60))


def locate(lat, lng):
    """Nearest NYC neighborhood for a coordinate, or None outside the city.
    The coordinate itself is never stored."""
    s, n, w, e = NYC_BOX
    if not (s <= lat <= n and w <= lng <= e):
        return None
    hood = min(NEIGHBORHOODS, key=lambda h: km(lat, lng, h["lat"], h["lng"]))
    if km(lat, lng, hood["lat"], hood["lng"]) > 3.0:
        return None  # out on the water or past the city line
    return hood


def nearby_hubs(hub):
    h = HUBS[hub]
    return {i for i, o in enumerate(HUBS)
            if i != hub and km(h["lat"], h["lng"], o["lat"], o["lng"]) < NEARBY_KM}


def _as_stop(row, course):
    name, cuisine, address, lat, lng = row
    return {"name": name, "cuisine": cuisine, "address": address,
            "lat": lat, "lng": lng, "course": course}


def _pick(rng, rows, near=None, avoid=(), limit_km=1.0, keep=None):
    rows = [r for r in rows if r[0] not in avoid and (keep is None or keep(r))]
    if not rows:
        return None
    if near:
        close = [r for r in rows if km(near["lat"], near["lng"], r[3], r[4]) <= limit_km]
        if not close:  # nothing in walking range: take the nearest few
            close = sorted(rows, key=lambda r: km(near["lat"], near["lng"], r[3], r[4]))[:3]
        rows = close
    return rng.choice(rows)


def pick_stops(hub, seed, diets=()):
    """Three walkable stops for one table. diets: strict diet types at the table."""
    rng = random.Random(seed)
    pools = STOPS[hub]
    allowed = set.intersection(*(DIET_CUISINES[d] for d in diets)) if diets else None
    diet_ok = (lambda r: r[1] in allowed) if allowed else None

    first = _pick(rng, pools["start"] + pools["small"])
    one = _as_stop(first, "Drinks & small plates")
    main = (_pick(rng, pools["main"] + pools["small"], one, {first[0]}, keep=diet_ok)
            or _pick(rng, pools["main"], one, {first[0]}))
    two = _as_stop(main, "Main course")
    last = _pick(rng, pools["sweet"] + pools["start"], two, {first[0], main[0]})
    three = _as_stop(last, "Dessert or a nightcap")
    two["walk"] = walk_minutes(one, two)
    three["walk"] = walk_minutes(two, three)
    if allowed and main[1] not in allowed:
        two["diet_note"] = "Fewest options nearby for your table's diet. Check the menu."
    elif allowed:
        two["diet_note"] = "Picked with your table's diet in mind. Check the menu."
    return [one, two, three]
