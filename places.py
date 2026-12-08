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


def _pick(rng, rows, near=None, avoid=(), limit_km=0.75, keep=None):
    rows = [r for r in rows if r[0] not in avoid and (keep is None or keep(r))]
    if not rows:
        return None
    if near:
        close = [r for r in rows if km(near["lat"], near["lng"], r[3], r[4]) <= limit_km]
        if not close:  # nothing in walking range: take the nearest few
            close = sorted(rows, key=lambda r: km(near["lat"], near["lng"], r[3], r[4]))[:3]
        rows = close
    return rng.choice(rows)


# What people can choose to do. Each plan is three stops: (label, kinds of place).
PLANS = {
    "classic": {"name": "Classic dinner", "blurb": "Drinks, a main course, then dessert",
                "stops": [("Drinks & small plates", ["start", "small"]), ("Main course", ["main", "small"]),
                          ("Dessert or a nightcap", ["sweet", "start"])]},
    "bars": {"name": "Bar hop", "blurb": "Three bars, small bites along the way",
             "stops": [("First round", ["start"]), ("Second bar", ["start", "small"]),
                       ("Nightcap", ["start"])]},
    "foodie": {"name": "Food crawl", "blurb": "Three different kitchens, no big meal",
               "stops": [("Small plates", ["small"]), ("Something different", ["main"]),
                         ("Sweet finish", ["sweet"])]},
    "sober": {"name": "Alcohol-free", "blurb": "Good food and dessert, no bars",
              "stops": [("Small plates", ["small", "main"]), ("Main course", ["main"]),
                        ("Dessert", ["sweet"])]},
}


def pick_stops(hub, seed, diets=(), plan="classic"):
    """Three walkable stops for one table. diets: strict diet types at the table."""
    rng = random.Random(seed)
    pools = STOPS[hub]
    allowed = set.intersection(*(DIET_CUISINES[d] for d in diets)) if diets else None
    diet_ok = (lambda r: r[1] in allowed) if allowed else None
    used, out, prev = set(), [], None
    for i, (course, kinds) in enumerate(PLANS.get(plan, PLANS["classic"])["stops"]):
        rows = [r for k in kinds for r in pools[k]] or pools["main"]
        keep = diet_ok if i == 1 else None  # the main stop follows the table's diet
        row = _pick(rng, rows, prev, used, keep=keep) or _pick(rng, rows, prev, used)
        stop = _as_stop(row, course)
        if prev:
            stop["walk"] = walk_minutes(prev, stop)
        if i == 1 and allowed:
            stop["diet_note"] = ("Picked with your table's diet in mind. Check the menu."
                                 if row[1] in allowed else
                                 "Fewest options nearby for your table's diet. Check the menu.")
        used.add(row[0])
        out.append(stop)
        prev = stop
    return out


def map_spots(hub):
    """Sample places in one area for the explore map."""
    kind_of = {"start": "bar", "small": "dinner", "main": "dinner", "sweet": "dessert"}
    seen, spots = set(), []
    for kind, rows in STOPS[hub].items():
        for name, cuisine, address, lat, lng in rows:
            if name not in seen:
                seen.add(name)
                spots.append({"name": name, "cuisine": cuisine, "address": address,
                              "lat": lat, "lng": lng, "kind": kind_of[kind]})
    return spots


# Ideas for after the last stop, by what the table chose to do.
AFTER = {
    "classic": [("Nightcap", "start"), ("Something sweet", "sweet"), ("Late-night bite", "small")],
    "bars": [("One more round", "start"), ("Late-night bite", "small"), ("Something sweet", "sweet")],
    "foodie": [("Something sweet", "sweet"), ("Nightcap", "start"), ("Late-night bite", "main")],
    "sober": [("Something sweet", "sweet"), ("Coffee or tea", "coffee"), ("Late-night bite", "small")],
}


def after_ideas(hub, plan, near, avoid, seed, each=2):
    """A few places near the meeting place for after dinner, never one of tonight's stops."""
    rng = random.Random(seed)
    pools = STOPS[hub]
    every = [r for rows in pools.values() for r in rows]
    out, used = [], set(avoid)
    for label, kind in AFTER.get(plan, AFTER["classic"]):
        rows = ([r for r in every if r[1] == "Coffee & Tea"] if kind == "coffee" else pools[kind])
        rows = [r for r in rows if r[0] not in used]
        close = [r for r in rows if km(near["lat"], near["lng"], r[3], r[4]) <= 0.9]  # ~15 min walk
        rows = close if len(close) >= each else [r for r in rows if km(near["lat"], near["lng"], r[3], r[4]) <= 1.5]
        rows.sort(key=lambda r: km(near["lat"], near["lng"], r[3], r[4]))
        for row in rng.sample(rows[:8], min(each, len(rows[:8]))):
            used.add(row[0])
            idea = _as_stop(row, label)
            idea["walk"] = walk_minutes(near, idea)
            out.append(idea)
    return out
