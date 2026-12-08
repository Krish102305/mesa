"""Turn tonight's sign-ups into tables of 4-6.

The model (model/pools.py) has already put each person in a pool. Here we:
  1. seat people with others from the same area and the same pool,
  2. never seat two people who blocked each other,
  3. keep budgets within one level,
  4. respect everyone's age range (both ways),
  5. seat people who want the same kind of night together first,
  6. balance genders and avoid the team's clash rules where a swap allows it.

Too few people (agreed policy, in order):
  1. widen the area to neighboring areas, same pool
  2. allow the next-closest pool
  3. (demo mode only) fill seats with clearly labeled sample travelers
  4. allow a table of 3
  5. otherwise the person is not seated tonight and is asked to join tomorrow
"""
import math
from dataclasses import dataclass, field

from model.pools import CENTROIDS

TARGET, MIN, MAX = 5, 4, 6


@dataclass
class Person:
    id: int
    pool: int
    hub: int
    age: int
    gender: str = "undisclosed"
    drinks: int = 2
    smokes: int = 0
    diet_strict: int = 0
    budget: int = 2
    blocked: set = field(default_factory=set)  # both directions
    sample: bool = False
    age_min: int = 18
    age_max: int = 99
    plan: str = "classic"


@dataclass
class Table:
    hub: int
    people: list
    note: str = ""


def _pool_distance(a, b):
    return sum((x - y) ** 2 for x, y in zip(CENTROIDS[a], CENTROIDS[b]))


def fits(p, people):
    """Can p sit with these people? No blocks, ages within everyone's range,
    budgets within one level."""
    if any(o.id in p.blocked or p.id in o.blocked for o in people):
        return False
    if any(not (o.age_min <= p.age <= o.age_max and p.age_min <= o.age <= p.age_max) for o in people):
        return False
    budgets = [o.budget for o in people] + [p.budget]
    return max(budgets) - min(budgets) <= 1


def clashes(people):
    """The team's clash rules, measured on the class data."""
    ages = [p.age for p in people]
    drinks = [p.drinks for p in people]
    smokes = [p.smokes for p in people]
    diets = [p.diet_strict for p in people]
    if max(ages) - min(ages) > 15:
        return True
    if 0 in drinks and max(drinks) >= 3:
        return True
    if 0 in smokes and 2 in smokes:
        return True
    if 2 in diets and diets.count(0) / len(diets) > 0.5:
        return True
    return False


def _sizes(n):
    k = max(math.ceil(n / MAX), min(n // MIN, round(n / TARGET)), 1)
    return [n // k + (1 if i < n % k else 0) for i in range(k)]


def _seat(group, hub, note=""):
    """Split one group into tables of 4-6. Returns (tables, leftovers)."""
    if len(group) < MIN:
        return [], list(group)
    group = sorted(group, key=lambda p: (p.age, p.id))  # similar ages sit together
    sizes = _sizes(len(group))
    seats = [[] for _ in sizes]
    left = []
    for p in group:
        for i, s in enumerate(seats):
            if len(s) < sizes[i] and fits(p, s):
                s.append(p)
                break
        else:
            left.append(p)
    tables = []
    for s in seats:
        if len(s) >= MIN:
            tables.append(Table(hub, s, note))
        else:
            left.extend(s)
    _balance(tables)
    return tables, left


def _swap_ok(a, b, pa, pb):
    ra = [p for p in a.people if p is not pa]
    rb = [p for p in b.people if p is not pb]
    return fits(pb, ra) and fits(pa, rb)


def _swap(a, b, pa, pb):
    a.people[a.people.index(pa)] = pb
    b.people[b.people.index(pb)] = pa


def _balance(tables):
    """One pass of swaps: mix genders, then fix clashes, without making things worse."""
    for a in tables:
        for b in tables:
            if a is b:
                continue
            for g in ("woman", "man"):
                other = "man" if g == "woman" else "woman"
                if any(p.gender == g for p in a.people):
                    continue
                give = [p for p in a.people if p.gender == other]
                take = [p for p in b.people if p.gender == g]
                if len(give) >= 2 and len(take) >= 2:
                    for pa in give:
                        pb = min(take, key=lambda p: abs(p.age - pa.age))
                        if _swap_ok(a, b, pa, pb):
                            _swap(a, b, pa, pb)
                            break
    for a in tables:
        if not clashes(a.people):
            continue
        for b in tables:
            if a is b:
                continue
            done = False
            for pa in list(a.people):
                for pb in list(b.people):
                    if not _swap_ok(a, b, pa, pb):
                        continue
                    _swap(a, b, pa, pb)
                    if not clashes(a.people) and not clashes(b.people):
                        done = True
                        break
                    _swap(a, b, pb, pa)  # undo
                if done:
                    break
            if done:
                break


def _join_existing(left, tables, ok, note):
    """Add leftovers to tables that still have a free seat."""
    rest = []
    for p in left:
        options = [t for t in tables if len(t.people) < MAX and ok(p, t) and fits(p, t.people)]
        if options:
            t = min(options, key=lambda t: (len(t.people), _pool_distance(p.pool, t.people[0].pool)))
            t.people.append(p)
            t.note = t.note or note
        else:
            rest.append(p)
    return rest


def _regroup(left, key, note):
    groups = {}
    for p in left:
        groups.setdefault(key(p), []).append(p)
    tables, rest = [], []
    for group in groups.values():
        made, leftover = _seat(group, group[0].hub, note)
        tables += made
        rest += leftover
    return tables, rest


def _borrow(group, tables, area):
    """1-2 people left over: take seats from big tables nearby so a table of 3 forms
    (e.g. 6 + 1 becomes 4 + 3)."""
    if not group or len(group) >= 3:
        return
    big = [t for t in tables if len(t.people) > MIN and area(t.people[0]) == area(group[0])]
    for t in sorted(big, key=lambda t: -len(t.people)):
        while len(group) < 3 and len(t.people) > MIN:
            p = next((p for p in reversed(t.people) if fits(p, group)), None)
            if not p:
                break
            t.people.remove(p)
            group.append(p)


def form_tables(people, nearby, samples=(), allow_three=True):
    """people: list of Person. nearby: hub -> set of neighboring hubs.
    samples: Person objects used only in demo mode. Returns (tables, not_seated)."""
    # 0. same area, same pool, same kind of night
    tables, left = _regroup(people, lambda p: (p.hub, p.pool, p.plan), "")
    more, left = _regroup(left, lambda p: (p.hub, p.pool), "")
    tables += more

    # 1. widen the area, same pool
    def area(p):
        return min({p.hub} | nearby.get(p.hub, set()))

    more, left = _regroup(left, lambda p: (area(p), p.pool), "Widened to nearby neighborhoods")
    tables += more
    left = _join_existing(left, tables,
                          lambda p, t: t.people[0].pool == p.pool
                          and t.hub in {p.hub} | nearby.get(p.hub, set()),
                          "Widened to nearby neighborhoods")

    # 2. next-closest pool, same or nearby area
    more, left = _regroup(left, lambda p: area(p), "Mixed with the closest pool")
    tables += more
    left = _join_existing(left, tables,
                          lambda p, t: t.hub in {p.hub} | nearby.get(p.hub, set()),
                          "Mixed with the closest pool")

    # 3. demo only: sample travelers fill the empty seats
    if samples and left:
        free = list(samples)
        groups = {}
        for p in left:
            groups.setdefault(area(p), []).append(p)
        left = []
        for group in groups.values():
            while group:
                seat = [group.pop(0)]
                while group and len(seat) < TARGET and fits(group[0], seat):
                    seat.append(group.pop(0))
                pool = seat[0].pool
                free.sort(key=lambda s: (_pool_distance(s.pool, pool), abs(s.age - seat[0].age)))
                for s in list(free):
                    if len(seat) >= TARGET:
                        break
                    if fits(s, seat):
                        seat.append(s)
                        free.remove(s)
                tables.append(Table(seat[0].hub, seat, "Demo: seats filled with sample travelers"))

    # 4. a table of 3 is better than no table
    if allow_three and left:
        rest = []
        groups = {}
        for p in left:
            groups.setdefault(area(p), []).append(p)
        for group in groups.values():
            _borrow(group, tables, area)
            while len(group) >= 3:
                seat = [group.pop(0)]
                for p in list(group):
                    if len(seat) < 3 and fits(p, seat):
                        seat.append(p)
                        group.remove(p)
                if len(seat) == 3:
                    tables.append(Table(seat[0].hub, seat, "Small table tonight"))
                else:
                    rest += seat
                    break
            rest += group
        left = rest

    return tables, left
