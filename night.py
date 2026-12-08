"""One MESA night: the clock, matching at 5:45 PM, and unlock codes."""
import random
import secrets
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

import matching
import places

NYC = ZoneInfo("America/New_York")

# The day, in New York time. Tables are set 12 hours before dinner,
# so groups can chat all day before they meet.
JOIN_CLOSES = time(6, 0)
MATCH_AT = time(6, 30)
START = time(18, 30)
STOP2 = time(19, 30)
STOP3 = time(20, 45)
WRAP = time(21, 30)

CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I

ICEBREAKERS = [
    "What's the best thing you've eaten on this trip so far?",
    "What's a dish from home everyone should try once?",
    "Window seat or aisle, and why?",
    "What brought you to New York this time?",
    "What's one place in the world you'd go back to tomorrow?",
    "What's the most 'only in New York' thing you've seen?",
    "Best meal you've had for under ten dollars, anywhere?",
    "What's something you always pack, even if you never use it?",
    "If this neighborhood were a song, what would it be?",
    "What's a tradition from where you grew up that surprises people?",
    "Which city surprised you the most?",
    "What's a skill you picked up while traveling?",
    "Coffee order? It says a lot about a person.",
    "What's on your list for the rest of your stay?",
    "What's the kindest thing a stranger has done for you on a trip?",
    "Sweet or savory breakfast, and defend it.",
    "What's a word in another language you wish English had?",
    "Late-night snack of choice in your home city?",
    "What's the longest you've ever traveled for a single meal?",
    "Museums, markets, or just walking: how do you get to know a city?",
    "What's a movie that made you want to visit somewhere?",
    "Who here has the best 'missed my flight' story?",
    "What would you order if you could only eat one cuisine for a year?",
    "What's a small thing that makes you feel at home anywhere?",
]


def at(day, t):
    return datetime.combine(day, t, tzinfo=NYC)


def times(day):
    return {"join_closes": at(day, JOIN_CLOSES), "match_at": at(day, MATCH_AT),
            "start": at(day, START), "stop2": at(day, STOP2),
            "stop3": at(day, STOP3), "wrap": at(day, WRAP)}


def icebreakers(table_id, stop):
    rng = random.Random(table_id * 31 + stop)
    return rng.sample(ICEBREAKERS, 2)


def new_code():
    return "".join(secrets.choice(CODE_LETTERS) for _ in range(6))


CROWD_SIZE = 250  # demo: sample travelers who "join" each night


def seed_crowd(cur, day):
    """Demo only: a different set of sample travelers joins every night, so tables
    form from a realistic crowd. They stay labeled as sample travelers."""
    cur.execute("""SELECT 1 FROM signups s JOIN users u ON u.id = s.user_id
                   WHERE s.night = %s AND u.is_sample LIMIT 1""", (day,))
    if cur.fetchone():
        return
    cur.execute("SELECT id FROM users WHERE is_sample ORDER BY id")
    ids = [r["id"] for r in cur.fetchall()]
    rng = random.Random(day.toordinal())
    for uid in rng.sample(ids, min(CROWD_SIZE, len(ids))):
        cur.execute("INSERT INTO signups (night, user_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (day, uid))


def _person(row, blocked):
    return matching.Person(
        id=row["id"], pool=row["pool"], hub=row["hub"], age=row["age"],
        gender=row["gender"] or "undisclosed", drinks=row["drinks"] or 0,
        smokes=row["smokes"] or 0, diet_strict=row["diet_strict"],
        budget=row["budget"], blocked=blocked.get(row["id"], set()),
        sample=row["is_sample"], age_min=row["age_min"], age_max=row["age_max"],
        plan=row["plan"])


def run_matching(cur, day, demo):
    """Form tonight's tables once. Called lazily by the first request after 6:30 AM."""
    cur.execute("SELECT pg_advisory_xact_lock(%s)", (day.toordinal(),))
    cur.execute("SELECT 1 FROM nights WHERE night = %s", (day,))
    if cur.fetchone():
        return
    cur.execute("""SELECT u.* FROM signups s JOIN users u ON u.id = s.user_id
                   WHERE s.night = %s ORDER BY s.created_at""", (day,))
    rows = cur.fetchall()
    cur.execute("SELECT blocker, blocked FROM blocks")
    blocked = {}
    for a, b in ((r["blocker"], r["blocked"]) for r in cur.fetchall()):
        blocked.setdefault(a, set()).add(b)
        blocked.setdefault(b, set()).add(a)

    people = [_person(r, blocked) for r in rows]
    samples = []
    if demo:
        cur.execute("""SELECT * FROM users WHERE is_sample AND id NOT IN
                       (SELECT user_id FROM signups WHERE night = %s)""", (day,))
        samples = [_person(r, blocked) for r in cur.fetchall()]
    nearby = {i: places.nearby_hubs(i) for i in range(len(places.HUBS))}
    tables, unseated = matching.form_tables(people, nearby, samples)

    diet_of = {r["id"]: r for r in rows}
    for t in tables:
        diets = sorted({diet_of[p.id]["diet_type"] for p in t.people
                        if p.id in diet_of and diet_of[p.id]["diet_strict"] == 2
                        and diet_of[p.id]["diet_type"] in places.DIET_CUISINES})
        seed = day.toordinal() * 1000 + min(p.id for p in t.people)
        plans = [p.plan for p in t.people if not p.sample] or [p.plan for p in t.people]
        plan = max(sorted(set(plans)), key=plans.count)  # what most people asked for
        stops = places.pick_stops(t.hub, seed, diets, plan)
        cur.execute("""INSERT INTO tables (night, hub, plan, stops, codes, clash, note)
                       VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                    (day, t.hub, plan, _json(stops), [new_code(), new_code()],
                     matching.clashes(t.people), t.note))
        table_id = cur.fetchone()["id"]
        if demo:
            greet(cur, table_id, [p for p in t.people if p.sample], stops[0]["name"], seed)
        for p in t.people:
            cur.execute("INSERT INTO seats (night, user_id, table_id) VALUES (%s, %s, %s)",
                        (day, p.id, table_id))
    for p in unseated:
        cur.execute("INSERT INTO seats (night, user_id, table_id) VALUES (%s, %s, NULL)",
                    (day, p.id))
    cur.execute("INSERT INTO nights (night) VALUES (%s)", (day,))


GREETINGS = [
    "Hi all! Excited for tonight 🙌",
    "Hey everyone, first time doing one of these. See you at {stop}!",
    "Anyone been to {stop} before?",
    "Hello! I'll be coming from the hotel, should be there right at 6:30.",
    "Can't wait. I'm the one who'll probably order too much food 😅",
    "Hi! Any tips for the rest of my week in NYC? Happy to swap recommendations tonight.",
]


def greet(cur, table_id, samples, stop, seed):
    """Demo only: sample travelers say hi in the group chat so it isn't empty."""
    rng = random.Random(seed)
    lines = rng.sample(GREETINGS, min(len(samples), 3))
    for p, line in zip(samples, lines):
        cur.execute("INSERT INTO messages (table_id, user_id, body) VALUES (%s, %s, %s)",
                    (table_id, p.id, line.format(stop=stop)))


def _json(v):
    from psycopg2.extras import Json
    return Json(v)


def shown_night(now, signed_up_today):
    """Which night the Tonight screen is about."""
    today = now.date()
    if now < at(today, JOIN_CLOSES) or signed_up_today:
        return today
    return today + timedelta(days=1)
