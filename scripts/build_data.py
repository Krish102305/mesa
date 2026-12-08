"""Build data/neighborhoods.json and data/stops.json from the team's
NYC restaurant inspections file (AiProjectTeam- repo, data/nyc_restaurants_clean.csv).

Usage: python scripts/build_data.py path/to/nyc_restaurants_clean.csv
"""
import csv
import json
import math
import random
import sys
from collections import defaultdict

# Matching areas. Every neighborhood belongs to the nearest one.
HUBS = [
    ("Lower Manhattan", 40.7180, -73.9990),
    ("The Villages & Chelsea", 40.7370, -73.9980),
    ("Midtown", 40.7560, -73.9840),
    ("Upper West Side", 40.7870, -73.9754),
    ("Upper East Side", 40.7736, -73.9566),
    ("Harlem & Upper Manhattan", 40.8160, -73.9465),
    ("North Brooklyn", 40.7140, -73.9530),
    ("Brownstone Brooklyn", 40.6840, -73.9800),
    ("South Brooklyn", 40.6250, -73.9600),
    ("Astoria & LIC", 40.7600, -73.9250),
    ("Eastern Queens", 40.7400, -73.8500),
    ("The Bronx", 40.8448, -73.8648),
    ("Staten Island", 40.5795, -74.1502),
]

SKIP_CUISINE = {"Unknown", "Other", "Bottled Beverages", "Chicken", "Hamburgers",
                "Hot Dogs", "Donuts", "Juice & Smoothies", "Coffee & Tea", "Bagels",
                "Sandwiches", "Sandwiches & Salads", "Salads", "Pizza"}
SMALL_PLATES = {"Tapas", "Spanish", "Mediterranean", "Middle Eastern", "Greek",
                "Turkish", "Japanese", "Korean", "French", "Italian"}
SWEET = {"Bakery & Desserts", "Ice Cream & Frozen Desserts", "Pancakes & Waffles"}
PER_ROLE = 70


def km(a, b):
    dy = (a[0] - b[0]) * 111.0
    dx = (a[1] - b[1]) * 111.0 * math.cos(math.radians(40.7))
    return math.hypot(dx, dy)


def nearest_hub(lat, lng):
    return min(range(len(HUBS)), key=lambda i: km((lat, lng), HUBS[i][1:]))


def title(s):
    return s.title() if s.isupper() else s


def role(r):
    kind, cuisine = r["restaurant_type"], r["cuisine"]
    if kind.startswith("Bar"):
        return "start"  # also reused as a nightcap below
    if kind.startswith("Bakery") or cuisine in SWEET:
        return "sweet"
    if kind.startswith("Restaurant") and cuisine not in SKIP_CUISINE:
        return "small" if cuisine in SMALL_PLATES else "main"
    return None


def main(path):
    rows = list(csv.DictReader(open(path, encoding="utf-8")))

    spots = defaultdict(list)
    for r in rows:
        if r["neighborhood"] and r["latitude"] and r["borough"]:
            spots[(r["neighborhood"], r["borough"])].append(
                (float(r["latitude"]), float(r["longitude"])))
    hoods = []
    for (name, borough), pts in sorted(spots.items()):
        if len(pts) < 8 or name.startswith("park-cemetery"):
            continue
        lat = sum(p[0] for p in pts) / len(pts)
        lng = sum(p[1] for p in pts) / len(pts)
        hoods.append({"name": name.replace("-", " / "), "borough": borough,
                      "lat": round(lat, 5), "lng": round(lng, 5),
                      "hub": nearest_hub(lat, lng)})

    by_hub_role = defaultdict(list)
    for r in rows:
        if (r["current_grade"] != "A" or r["chain"] or r["not_yet_inspected"] == "True"
                or not r["latitude"] or not r["address"]):
            continue
        kind = role(r)
        if not kind:
            continue
        lat, lng = float(r["latitude"]), float(r["longitude"])
        hub = nearest_hub(lat, lng)
        if km((lat, lng), HUBS[hub][1:]) > 4.0:
            continue
        stop = [title(r["name"]), r["cuisine"], " ".join(title(r["address"]).split()),
                round(lat, 5), round(lng, 5)]
        by_hub_role[(hub, kind)].append(stop)

    rng = random.Random(42)
    stops = []
    for hub in range(len(HUBS)):
        out = {}
        for kind in ("start", "small", "main", "sweet"):
            pool = by_hub_role[(hub, kind)]
            rng.shuffle(pool)
            out[kind] = pool[:PER_ROLE]
        stops.append(out)

    json.dump({"hubs": [{"name": n, "lat": a, "lng": b} for n, a, b in HUBS],
               "neighborhoods": hoods},
              open("data/neighborhoods.json", "w"), separators=(",", ":"))
    json.dump(stops, open("data/stops.json", "w"), separators=(",", ":"))
    print(len(hoods), "neighborhoods")
    for i, s in enumerate(stops):
        print(HUBS[i][0], {k: len(v) for k, v in s.items()})


if __name__ == "__main__":
    main(sys.argv[1])
