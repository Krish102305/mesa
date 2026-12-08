import random

import places
from matching import Person, clashes, form_tables
from model.pools import assign_pool

NEARBY = {i: places.nearby_hubs(i) for i in range(len(places.HUBS))}


def crowd(n, hub=1, pool=2, seed=0):
    rng = random.Random(seed)
    return [Person(id=i, pool=pool, hub=hub, age=rng.randint(24, 34),
                   gender=rng.choice(["woman", "man"]), drinks=2) for i in range(n)]


def seated(tables):
    return [p.id for t in tables for p in t.people]


def test_model_matches_team_v2():
    # 25-year-old, social drinker, non-smoker, flexible, one language -> pool 2
    p = assign_pool({"age": 25, "drinks": 2, "smokes": 0, "n_languages": 1,
                     "diet_strictness": "flexible"})
    assert p["pool"] == 2
    p = assign_pool({"age": 55, "drinks": 1, "smokes": 0, "n_languages": 1,
                     "diet_strictness": "flexible"})
    assert p["pool"] == 3


def test_tables_are_4_to_6_and_everyone_is_seated_once():
    for n in range(4, 40):
        tables, left = form_tables(crowd(n), NEARBY)
        assert all(4 <= len(t.people) <= 6 or t.note == "Small table tonight"
                   for t in tables), n
        assert all(len(t.people) >= 3 for t in tables), n
        assert sorted(seated(tables) + [p.id for p in left]) == list(range(n))
        assert not left, n


def test_same_pool_first():
    people = crowd(5, pool=2) + [Person(id=100 + i, pool=4, hub=1, age=30) for i in range(5)]
    tables, _ = form_tables(people, NEARBY)
    for t in tables:
        assert len({p.pool for p in t.people}) == 1


def test_blocked_people_never_share_a_table():
    people = crowd(10)
    people[0].blocked.add(1)
    people[1].blocked.add(0)
    tables, left = form_tables(people, NEARBY)
    for t in tables:
        ids = {p.id for p in t.people}
        assert not {0, 1} <= ids


def test_budgets_within_one_level():
    people = crowd(10)
    for p in people[:5]:
        p.budget = 1
    for p in people[5:]:
        p.budget = 3
    tables, _ = form_tables(people, NEARBY)
    for t in tables:
        b = [p.budget for p in t.people]
        assert max(b) - min(b) <= 1


def test_too_few_widens_area_then_pool_then_three_then_cancels():
    lower, village = 0, 1  # neighboring areas
    assert village in NEARBY[lower]
    # 2 + 2 of the same pool in neighboring areas -> one table, area widened
    people = crowd(2, hub=lower) + [Person(id=50 + i, pool=2, hub=village, age=30) for i in range(2)]
    tables, left = form_tables(people, NEARBY)
    assert len(tables) == 1 and "Widened" in tables[0].note and not left
    # 2 + 2 of different pools in one area -> mixed with the closest pool
    people = crowd(2, pool=2) + [Person(id=60 + i, pool=4, hub=1, age=30) for i in range(2)]
    tables, left = form_tables(people, NEARBY)
    assert len(tables) == 1 and "closest pool" in tables[0].note
    # 3 people -> small table
    tables, left = form_tables(crowd(3), NEARBY)
    assert len(tables) == 1 and len(tables[0].people) == 3
    # 2 people -> not seated tonight
    tables, left = form_tables(crowd(2), NEARBY)
    assert not tables and len(left) == 2


def test_demo_samples_fill_seats():
    samples = [Person(id=1000 + i, pool=i % 5, hub=0, age=30, sample=True) for i in range(40)]
    tables, left = form_tables(crowd(1), NEARBY, samples)
    assert len(tables) == 1 and len(tables[0].people) == 5 and not left
    assert sum(p.sample for p in tables[0].people) == 4


def test_clash_rules():
    base = dict(pool=0, hub=0, gender="man")
    assert clashes([Person(id=1, age=22, **base), Person(id=2, age=40, **base)])
    assert clashes([Person(id=1, age=30, drinks=0, **base), Person(id=2, age=30, drinks=3, **base)])
    assert not clashes([Person(id=1, age=30, **base), Person(id=2, age=33, **base)])


def test_genders_mixed_when_possible():
    people = [Person(id=i, pool=2, hub=1, age=30, gender="man") for i in range(5)]
    people += [Person(id=10 + i, pool=2, hub=1, age=30, gender="woman") for i in range(5)]
    tables, _ = form_tables(people, NEARBY)
    for t in tables:
        assert len({p.gender for p in t.people}) == 2


def test_stops_are_walkable_and_follow_diet():
    stops = places.pick_stops(1, seed=7, diets=["vegetarian"])
    assert [s["course"] for s in stops][1] == "Main course"
    assert stops[1]["cuisine"] in places.DIET_CUISINES["vegetarian"]
    assert stops[1]["walk"] <= 20 and stops[2]["walk"] <= 20
    assert places.locate(40.7265, -73.9815)["name"] == "East Village"
    assert places.locate(51.5, -0.12) is None  # London


def test_age_ranges_both_ways():
    people = crowd(10)
    for p in people[:5]:
        p.age, p.age_min, p.age_max = 24, 20, 28
    for p in people[5:]:
        p.age, p.age_min, p.age_max = 40, 35, 50
    tables, left = form_tables(people, NEARBY)
    for t in tables:
        assert len({p.age for p in t.people}) == 1


def test_same_plan_first():
    people = crowd(10)
    for p in people[:5]:
        p.plan = "bars"
    tables, _ = form_tables(people, NEARBY)
    for t in tables:
        assert len({p.plan for p in t.people}) == 1


def test_every_plan_gives_three_stops():
    for plan in places.PLANS:
        stops = places.pick_stops(2, seed=3, plan=plan)
        assert len(stops) == 3 and len({s["name"] for s in stops}) == 3
