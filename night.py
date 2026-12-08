"""One MESA night: the clock, matching at 6:30 AM, late joins, and unlock codes."""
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
LATE_CLOSES = time(17, 30)  # after 6:30 AM you can still join; we seat you as soon as a table fits
CHECKIN_FROM = time(17, 45)  # check in at the meeting place from here on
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
            "late_closes": at(day, LATE_CLOSES), "checkin_from": at(day, CHECKIN_FROM),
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
    blocked = _blocks(cur)

    people = [_person(r, blocked) for r in rows]
    samples = []
    if demo:
        cur.execute("""SELECT * FROM users WHERE is_sample AND id NOT IN
                       (SELECT user_id FROM signups WHERE night = %s)""", (day,))
        samples = [_person(r, blocked) for r in cur.fetchall()]
    nearby = {i: places.nearby_hubs(i) for i in range(len(places.HUBS))}
    tables, unseated = matching.form_tables(people, nearby, samples)

    for t in tables:
        save_table(cur, day, t, demo)
    for p in unseated:
        cur.execute("INSERT INTO seats (night, user_id, table_id) VALUES (%s, %s, NULL)",
                    (day, p.id))
    cur.execute("INSERT INTO nights (night) VALUES (%s)", (day,))


def save_table(cur, day, t, demo):
    """Store one formed table: its stops, codes and seats. Returns the table id."""
    ids = [p.id for p in t.people]
    cur.execute("SELECT id, diet_type, diet_strict FROM users WHERE id = ANY(%s)", (ids,))
    diets = sorted({r["diet_type"] for r in cur.fetchall()
                    if r["diet_strict"] == 2 and r["diet_type"] in places.DIET_CUISINES})
    seed = day.toordinal() * 1000 + min(ids)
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
        cur.execute("""INSERT INTO seats (night, user_id, table_id) VALUES (%s, %s, %s)
                       ON CONFLICT (night, user_id) DO UPDATE SET table_id = EXCLUDED.table_id""",
                    (day, p.id, table_id))
    return table_id


def _blocks(cur):
    cur.execute("SELECT blocker, blocked FROM blocks")
    blocked = {}
    for a, b in ((r["blocker"], r["blocked"]) for r in cur.fetchall()):
        blocked.setdefault(a, set()).add(b)
        blocked.setdefault(b, set()).add(a)
    return blocked


def system_message(cur, table_id, user_id, body):
    cur.execute("INSERT INTO messages (table_id, user_id, body, kind) VALUES (%s, %s, %s, 'system')",
                (table_id, user_id, body))


LATE_TABLE = 5  # a late joiner makes a table of 4 or 5, never bigger


def place_waiting(cur, day, demo):
    """Seat people who are still waiting tonight (joined after 6:30 AM, or not seated
    in the morning). In order:
      1. an existing table nearby with 3 or 4 people where they fit -> a table of 4 or 5
      2. 4+ waiting people who fit together -> a new table
      3. (demo only) a new table filled with labeled sample travelers
    Everyone else keeps waiting until LATE_CLOSES. Returns the ids that were seated."""
    waiting_sql = """SELECT u.* FROM seats s JOIN users u ON u.id = s.user_id
                     WHERE s.night = %s AND s.table_id IS NULL AND NOT u.is_sample
                     ORDER BY s.user_id"""
    cur.execute(waiting_sql + " LIMIT 1", (day,))
    if not cur.fetchone():
        return []  # nobody waiting: skip the lock (this runs on every Tonight refresh)
    cur.execute("SELECT pg_advisory_xact_lock(%s)", (day.toordinal(),))
    cur.execute(waiting_sql, (day,))
    waiting = cur.fetchall()
    if not waiting:
        return []
    blocked = _blocks(cur)
    cur.execute("""SELECT s.table_id, t.hub, t.unlocked, u.* FROM seats s
                   JOIN tables t ON t.id = s.table_id JOIN users u ON u.id = s.user_id
                   WHERE s.night = %s""", (day,))
    tables = {}
    for r in cur.fetchall():
        tables.setdefault(r["table_id"], {"hub": r["hub"], "unlocked": r["unlocked"], "people": []})
        tables[r["table_id"]]["people"].append(_person(r, blocked))

    seated, rest = [], []
    for row in waiting:
        p = _person(row, blocked)
        area = {p.hub} | places.nearby_hubs(p.hub)
        options = [(tid, t) for tid, t in tables.items()
                   if t["hub"] in area and t["unlocked"] == 1
                   and 3 <= len(t["people"]) < LATE_TABLE and matching.fits(p, t["people"])]
        if not options:
            rest.append(p)
            continue
        # fill a table of 4 first (it becomes 5), then a table of 3; same area, closest pool
        tid, t = min(options, key=lambda o: (-len(o[1]["people"]), o[1]["hub"] != p.hub,
                                             matching._pool_distance(p.pool, o[1]["people"][0].pool)))
        t["people"].append(p)
        cur.execute("UPDATE seats SET table_id = %s WHERE night = %s AND user_id = %s",
                    (tid, day, p.id))
        system_message(cur, tid, p.id, f"{row['first_name']} joined the table")
        seated.append(p.id)

    if len(rest) >= matching.MIN:
        nearby = {i: places.nearby_hubs(i) for i in range(len(places.HUBS))}
        made, rest = matching.form_tables(rest, nearby, allow_three=False)
        for t in made:
            save_table(cur, day, t, demo)
            seated += [p.id for p in t.people]

    if demo and rest:
        cur.execute("""SELECT * FROM users WHERE is_sample AND id NOT IN
                       (SELECT user_id FROM signups WHERE night = %s)
                       AND id NOT IN (SELECT user_id FROM seats WHERE night = %s)""", (day, day))
        free = [_person(r, blocked) for r in cur.fetchall()]
        for p in rest:
            near = sorted((s for s in free if s.hub in {p.hub} | places.nearby_hubs(p.hub)),
                          key=lambda s: (matching._pool_distance(s.pool, p.pool), abs(s.age - p.age)))
            seat = [p]
            for s in near:
                if len(seat) >= 4:
                    break
                if matching.fits(s, seat):
                    seat.append(s)
                    free.remove(s)
            if len(seat) >= 4:
                save_table(cur, day, matching.Table(p.hub, seat,
                           "Demo: late table filled with sample travelers"), demo)
                seated.append(p.id)
    return seated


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
    """Which night the Tonight screen is about. Until 5:30 PM you can still join tonight."""
    today = now.date()
    if now < at(today, LATE_CLOSES) or signed_up_today:
        return today
    return today + timedelta(days=1)
