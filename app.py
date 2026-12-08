"""MESA backend: JSON API + the built React app."""
import base64
import re
import os
from datetime import datetime, timedelta, time
from functools import wraps

from dotenv import load_dotenv
from flask import Flask, abort, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

import db
import night
import places

load_dotenv()

DEMO = os.environ.get("DEMO_MODE") == "1"
CROWD = DEMO and os.environ.get("DEMO_CROWD", "1") == "1"  # sample travelers join each night
DIST = os.path.join(os.path.dirname(__file__), "frontend", "dist")

app = Flask(__name__, static_folder=None)
app.secret_key = os.environ["SECRET_KEY"]
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                  SESSION_COOKIE_SECURE=os.environ.get("COOKIE_SECURE") == "1",
                  PERMANENT_SESSION_LIFETIME=timedelta(days=30),
                  MAX_CONTENT_LENGTH=2 * 1024 * 1024)
app.teardown_appcontext(db.close)

INTERESTS = ["Food & markets", "Live music", "Art & museums", "Nightlife", "Outdoors",
             "Photography", "Film", "Books", "Sports", "Tech", "Fashion", "Cooking",
             "Wine & cocktails", "Coffee", "Comedy", "Theatre", "Languages", "History"]
SHAREABLE = ["photo", "age", "home_city", "languages", "bio", "interests", "socials"]
DIETS = ["none", "vegetarian", "vegan", "kosher", "halal", "gluten-free", "other"]
GENDERS = ["woman", "man", "nonbinary", "undisclosed"]
SCORE_KEYS = ["food", "company", "route", "value"]  # rated 1-5 after the night
REPORT_REASONS = ["Made me uncomfortable", "Harassment", "Didn't show up",
                  "Fake profile", "Unsafe behavior", "Something else"]


# ---------- helpers ----------

def now():
    real = datetime.now(night.NYC)
    if DEMO and session.get("demo_offset"):
        return real + timedelta(seconds=session["demo_offset"])
    return real


def fail(message, status=400):
    return jsonify(error=message), status


def login_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        if "uid" not in session:
            return fail("Please log in.", 401)
        return view(*args, **kwargs)
    return wrapper


def get_user(uid):
    cur = db.cursor()
    cur.execute("SELECT * FROM users WHERE id = %s", (uid,))
    return cur.fetchone()


def me():
    user = get_user(session["uid"])
    if not user:
        session.clear()
        abort(401)
    return user


def tablemates(uid):
    """Everyone who has ever shared a table with uid."""
    cur = db.cursor()
    cur.execute("""SELECT DISTINCT b.user_id FROM seats a JOIN seats b
                   ON a.table_id = b.table_id WHERE a.user_id = %s AND b.user_id <> %s""",
                (uid, uid))
    return {r["user_id"] for r in cur.fetchall()}


def private_view(u):
    """Everything about yourself, for your own screens."""
    keep = ["id", "email", "onboarded", "first_name", "age", "gender", "home_city", "bio",
            "interests", "instagram", "facebook", "age_min", "age_max", "plan", "n_languages", "drinks", "smokes", "diet_type",
            "diet_strict", "budget", "neighborhood", "share", "notify"]
    out = {k: u[k] for k in keep}
    out["photo"] = f"/api/photo/{u['id']}?v={len(u['photo'])}" if u["photo"] else None
    out["area"] = places.HUBS[u["hub"]]["name"] if u["hub"] is not None else None
    return out


def card(u, viewer):
    """What one tablemate may see: only the fields this person chose to share."""
    share = set(u["share"])
    c = {"id": u["id"], "first_name": u["first_name"], "sample": u["is_sample"]}
    if "photo" in share and u["photo"]:
        c["photo"] = f"/api/photo/{u['id']}?v={len(u['photo'])}"
    if "age" in share:
        c["age"] = u["age"]
    if "home_city" in share and u["home_city"]:
        c["home_city"] = u["home_city"]
    if "languages" in share and u["n_languages"]:
        c["languages"] = u["n_languages"]
    if "bio" in share and u["bio"]:
        c["bio"] = u["bio"]
    if "interests" in share:
        c["interests"] = u["interests"]
        c["in_common"] = [i for i in u["interests"] if i in viewer["interests"]]
    if "socials" in share:
        c.update(socials(u))
    return c


def socials(u):
    out = {}
    if u["instagram"]:
        out["instagram"] = u["instagram"]
    if u["facebook"]:
        out["facebook"] = u["facebook"]
    return out


# ---------- accounts ----------

@app.post("/api/signup")
def signup():
    data = request.get_json(force=True)
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    if "@" not in email or "." not in email.split("@")[-1]:
        return fail("Enter a valid email.")
    if len(password) < 8:
        return fail("Use at least 8 characters for your password.")
    cur = db.cursor()
    cur.execute("SELECT 1 FROM users WHERE email = %s", (email,))
    if cur.fetchone():
        return fail("That email already has an account. Log in instead.")
    cur.execute("INSERT INTO users (email, password_hash) VALUES (%s, %s) RETURNING id",
                (email, generate_password_hash(password)))
    session.clear()
    session.permanent = True
    session["uid"] = cur.fetchone()["id"]
    return jsonify(user=private_view(me()))


@app.post("/api/login")
def login():
    data = request.get_json(force=True)
    cur = db.cursor()
    cur.execute("SELECT * FROM users WHERE email = %s AND NOT is_sample",
                ((data.get("email") or "").strip().lower(),))
    user = cur.fetchone()
    if not user or not check_password_hash(user["password_hash"], data.get("password") or ""):
        return fail("Email or password is incorrect.", 401)
    session.clear()
    session.permanent = True
    session["uid"] = user["id"]
    return jsonify(user=private_view(user))


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@app.get("/api/config")
def config():
    return jsonify(demo=DEMO, interests=INTERESTS, shareable=SHAREABLE, diets=DIETS,
                   plans=[{"id": k, "name": v["name"], "blurb": v["blurb"]} for k, v in places.PLANS.items()],
                   genders=GENDERS, report_reasons=REPORT_REASONS,
                   neighborhoods=sorted((n["name"], n["borough"]) for n in places.NEIGHBORHOODS))


@app.get("/api/me")
def get_me():
    if "uid" not in session:
        return jsonify(user=None)
    return jsonify(user=private_view(me()))


def clean_handle(value):
    """Accept @name, name or a profile link. Returns the username, None or False."""
    value = (value or "").strip()
    if not value:
        return None
    value = re.sub(r"^(https?://)?(www\.|m\.)?(instagram|facebook)\.com/", "", value).strip("/@ ")
    value = value.split("?")[0]
    return value if re.fullmatch(r"[A-Za-z0-9._-]{1,50}", value) else False


def _int(data, key, lo, hi):
    v = data.get(key)
    if v is None or v == "":
        return None
    v = int(v)
    if not lo <= v <= hi:
        raise ValueError(key)
    return v


@app.put("/api/me")
@login_required
def update_me():
    data = request.get_json(force=True)
    user = me()
    fields = {}
    try:
        if "first_name" in data:
            name = (data["first_name"] or "").strip()[:30]
            if not name:
                return fail("Add your first name.")
            fields["first_name"] = name
        if "age" in data:
            age = _int(data, "age", 0, 120)
            if age is None or age < 18:
                return fail("MESA is for travelers 18 and over.")
            fields["age"] = age
        for key, lo, hi in [("n_languages", 1, 5), ("drinks", 0, 4), ("smokes", 0, 2),
                            ("diet_strict", 0, 2), ("budget", 1, 3)]:
            if key in data:
                fields[key] = _int(data, key, lo, hi)
    except (ValueError, TypeError):
        return fail("Some answers are out of range.")
    for key, allowed in [("gender", GENDERS), ("diet_type", DIETS)]:
        if key in data:
            if data[key] not in allowed:
                return fail(f"Pick a {key.replace('_', ' ')}.")
            fields[key] = data[key]
    for key, limit in [("home_city", 40), ("bio", 160)]:
        if key in data:
            fields[key] = (data[key] or "").strip()[:limit] or None
    for key in ("instagram", "facebook"):
        if key in data:
            handle = clean_handle(data[key])
            if handle is False:
                return fail(f"That doesn't look like a {key.title()} username.")
            fields[key] = handle
    if "plan" in data:
        if data["plan"] not in places.PLANS:
            return fail("Pick what you'd like to do.")
        fields["plan"] = data["plan"]
    if "age_min" in data or "age_max" in data:
        try:
            lo = _int(data, "age_min", 18, 99) or user["age_min"]
            hi = _int(data, "age_max", 18, 99) or user["age_max"]
        except (ValueError, TypeError):
            return fail("Ages go from 18 to 99.")
        if lo > hi or hi - lo < 4:
            return fail("Leave at least a 4-year age range.")
        fields["age_min"], fields["age_max"] = lo, hi
    if "interests" in data:
        fields["interests"] = [i for i in INTERESTS if i in data["interests"]][:8]
    if "share" in data:
        fields["share"] = [s for s in SHAREABLE if s in data["share"]]
    if "notify" in data:
        fields["notify"] = bool(data["notify"])
    if "neighborhood" in data:
        hood = places.HOOD_BY_NAME.get(data["neighborhood"])
        if not hood:
            return fail("Pick a New York neighborhood.")
        fields["neighborhood"], fields["hub"] = hood["name"], hood["hub"]

    merged = {**user, **fields}
    if merged["age"] and merged["n_languages"] and merged["drinks"] is not None:
        fields["pool"] = db.pool_for(merged)  # the model runs here, on the server only
    merged = {**user, **fields}
    fields["onboarded"] = all(merged[k] is not None for k in
                              ["first_name", "age", "n_languages", "drinks", "smokes",
                               "neighborhood"])
    if fields:
        cols = ", ".join(f"{k} = %s" for k in fields)
        db.cursor().execute(f"UPDATE users SET {cols} WHERE id = %s",
                            (*fields.values(), user["id"]))
    return jsonify(user=private_view(me()))


@app.post("/api/me/photo")
@login_required
def upload_photo():
    data = request.get_json(force=True).get("photo") or ""
    if not data:
        db.cursor().execute("UPDATE users SET photo = NULL WHERE id = %s", (session["uid"],))
        return jsonify(user=private_view(me()))
    if not data.startswith("data:image/jpeg;base64,"):
        return fail("Upload a photo.")
    raw = base64.b64decode(data.split(",", 1)[1])
    if len(raw) > 400_000 or not raw.startswith(b"\xff\xd8"):
        return fail("That photo is too large.")
    db.cursor().execute("UPDATE users SET photo = %s WHERE id = %s", (raw, session["uid"]))
    return jsonify(user=private_view(me()))


@app.get("/api/photo/<int:uid>")
@login_required
def photo(uid):
    viewer = session["uid"]
    u = get_user(uid)
    if not u or not u["photo"]:
        abort(404)
    if uid != viewer and ("photo" not in u["share"] or uid not in tablemates(viewer)):
        abort(404)
    resp = app.response_class(bytes(u["photo"]), mimetype="image/jpeg")
    resp.headers["Cache-Control"] = "private, max-age=86400"
    return resp


@app.delete("/api/me")
@login_required
def delete_me():
    db.cursor().execute("DELETE FROM users WHERE id = %s", (session["uid"],))
    session.clear()
    return jsonify(ok=True)


@app.post("/api/location")
@login_required
def location():
    """Turn coordinates into a neighborhood. The coordinates are not stored."""
    data = request.get_json(force=True)
    try:
        hood = places.locate(float(data["lat"]), float(data["lng"]))
    except (KeyError, TypeError, ValueError):
        return fail("Couldn't read your location.")
    if not hood:
        return jsonify(in_nyc=False)
    return jsonify(in_nyc=True, neighborhood=hood["name"], borough=hood["borough"])


# ---------- tonight ----------

def _night_for(user):
    t = now()
    cur = db.cursor()
    cur.execute("SELECT 1 FROM signups WHERE night = %s AND user_id = %s",
                (t.date(), user["id"]))
    return night.shown_night(t, bool(cur.fetchone()))


def _table_payload(table_id, user, t):
    cur = db.cursor()
    cur.execute("SELECT * FROM tables WHERE id = %s", (table_id,))
    table = cur.fetchone()
    cur.execute("""SELECT u.* FROM seats s JOIN users u ON u.id = s.user_id
                   WHERE s.table_id = %s ORDER BY u.id""", (table_id,))
    members = cur.fetchall()
    day = table["night"]
    when = night.times(day)
    clock = [when["start"], when["stop2"], when["stop3"]]
    stops = []
    for i, stop in enumerate(table["stops"]):
        item = {"n": i + 1, "course": stop["course"], "time": clock[i].isoformat(),
                "walk": stop.get("walk"), "unlocked": i < table["unlocked"]}
        if item["unlocked"]:
            item.update(stop)
            item["icebreakers"] = night.icebreakers(table_id, i)
        elif i == table["unlocked"]:
            # the next stop: a circle around the current stop, never the place itself
            prev = table["stops"][i - 1]
            reach = places.km(prev["lat"], prev["lng"], stop["lat"], stop["lng"])
            item["hint"] = {"lat": prev["lat"], "lng": prev["lng"],
                            "radius": round(max(reach * 1000 * 1.3, 350), -1)}
        stops.append(item)
    cur.execute("SELECT * FROM feedback WHERE table_id = %s AND user_id = %s",
                (table_id, user["id"]))
    fb = cur.fetchone()
    cur.execute("SELECT to_user FROM connects WHERE table_id = %s AND from_user = %s",
                (table_id, user["id"]))
    picked = [r["to_user"] for r in cur.fetchall()]
    cur.execute("""SELECT a.to_user FROM connects a JOIN connects b
                   ON a.table_id = b.table_id AND a.from_user = b.to_user
                   AND a.to_user = b.from_user
                   WHERE a.table_id = %s AND a.from_user = %s""", (table_id, user["id"]))
    mutual = {r["to_user"] for r in cur.fetchall()}
    cur.execute("SELECT user_id, arrived_at, late_by, joined_late FROM seats WHERE table_id = %s",
                (table_id,))
    seat_of = {r["user_id"]: r for r in cur.fetchall()}
    sample_ids = {m["id"] for m in members if m["is_sample"]}

    def status(uid):
        r = seat_of.get(uid) or {}
        if r.get("arrived_at"):
            return "here"
        if DEMO and uid in sample_ids and t >= when["start"] - timedelta(minutes=12 - uid % 11):
            return "here"  # demo: sample travelers turn up around 6:30
        if r.get("late_by"):
            return f"late {r['late_by']}"
        return None

    first = table["stops"][0]
    meet = {"name": first["name"], "address": first["address"], "lat": first["lat"],
            "lng": first["lng"], "time": when["start"].isoformat()}
    mine = seat_of.get(user["id"]) or {}
    after = None
    if mine.get("arrived_at") or table["unlocked"] >= 3:
        ideas = places.after_ideas(table["hub"], table["plan"], first,
                                   [s["name"] for s in table["stops"]], table_id)
        cur.execute("SELECT user_id, pick FROM after_votes WHERE table_id = %s", (table_id,))
        votes = cur.fetchall()
        for idea in ideas:
            idea["votes"] = sum(v["pick"] == idea["name"] for v in votes)
        my_vote = next((v["pick"] for v in votes if v["user_id"] == user["id"]), None)
        top = max(ideas, key=lambda i: i["votes"]) if ideas else None
        after = {"ideas": ideas, "mine": my_vote,
                 "top": top["name"] if top and top["votes"] else None}
    others = []
    for m in members:
        if m["id"] == user["id"]:
            continue
        c = card(m, user)
        c["status"] = status(m["id"])
        if m["id"] in mutual:
            c.update(socials(m))
            c["mutual"] = True
        others.append(c)
    return {
        "id": table_id, "night": day.isoformat(), "area": places.HUBS[table["hub"]]["name"],
        "plan": places.PLANS[table["plan"]]["name"], "hub": table["hub"],
        "note": table["note"], "unlocked": table["unlocked"], "stops": stops,
        "people": others, "me": {**card(user, user), "status": status(user["id"])},
        "size": len(members), "meet": meet, "after": after,
        "joined_late": bool(mine.get("joined_late")),
        "checkin_open": when["checkin_from"] <= t < when["wrap"],
        "wrap_open": table["unlocked"] >= 3 or t >= when["wrap"],
        "feedback": bool(fb), "connects": picked,
    }


@app.get("/api/tonight")
@login_required
def tonight():
    user = me()
    t = now()
    day = _night_for(user)
    when = night.times(day)
    cur = db.cursor()
    if CROWD:
        night.seed_crowd(cur, day)
    if t >= when["match_at"]:
        night.run_matching(cur, day, DEMO)
        if t < when["late_closes"]:
            night.place_waiting(cur, day, DEMO)
    cur.execute("SELECT 1 FROM signups WHERE night = %s AND user_id = %s", (day, user["id"]))
    joined = bool(cur.fetchone())
    cur.execute("""SELECT count(*) AS n FROM signups s JOIN users u ON u.id = s.user_id
                   WHERE s.night = %s AND u.hub = %s""", (day, user["hub"]))
    nearby = cur.fetchone()["n"]

    cur.execute("SELECT 1 FROM signups WHERE night = %s AND user_id = %s",
                (t.date() + timedelta(days=1), user["id"]))
    state = {"night": day.isoformat(), "now": t.isoformat(), "demo": DEMO,
             "joined_tomorrow": bool(cur.fetchone()),
             "times": {k: v.isoformat() for k, v in when.items()},
             "is_today": day == t.date(), "joined": joined, "nearby_count": nearby}
    if t < when["join_closes"]:
        state["stage"] = "open"
    elif not joined:
        state["stage"] = "late_open"  # until 5:30 PM: join and get seated as soon as a table fits
    elif t < when["match_at"]:
        state["stage"] = "setting"
    else:
        cur.execute("SELECT table_id FROM seats WHERE night = %s AND user_id = %s",
                    (day, user["id"]))
        seat = cur.fetchone()
        if seat and seat["table_id"]:
            state["stage"] = "seated"
            state["table"] = _table_payload(seat["table_id"], user, t)
        elif t < when["late_closes"]:
            state["stage"] = "waiting"
        else:
            state["stage"] = "not_seated"
    return jsonify(state)


@app.post("/api/tonight/join")
@login_required
def join():
    user = me()
    if not user["onboarded"]:
        return fail("Finish your profile first.")
    t = now()
    day = _night_for(user)
    if (request.get_json(silent=True) or {}).get("tomorrow"):
        day = t.date() + timedelta(days=1)
    when = night.times(day)
    if t >= when["late_closes"]:
        return fail("Joining for tonight closed at 5:30 PM. Join tomorrow instead.")
    cur = db.cursor()
    cur.execute("INSERT INTO signups (night, user_id) VALUES (%s, %s) "
                "ON CONFLICT DO NOTHING", (day, user["id"]))
    if t >= when["match_at"]:
        # late join: a table with a free seat, or enough people to form a new one
        night.run_matching(cur, day, DEMO)
        cur.execute("""INSERT INTO seats (night, user_id, table_id, joined_late)
                       VALUES (%s, %s, NULL, TRUE) ON CONFLICT DO NOTHING""", (day, user["id"]))
        night.place_waiting(cur, day, DEMO)
    return tonight()


@app.post("/api/tonight/cancel")
@login_required
def cancel():
    user = me()
    t = now()
    day = _night_for(user)
    cur = db.cursor()
    cur.execute("SELECT table_id FROM seats WHERE night = %s AND user_id = %s", (day, user["id"]))
    seat = cur.fetchone()
    if seat and seat["table_id"]:
        return fail("Your table is set. Let them know in the group chat if you can't make it.")
    if night.at(day, night.JOIN_CLOSES) <= t < night.at(day, night.MATCH_AT):
        return fail("Tables are being set right now. Try again after 6:30 AM.")
    cur.execute("DELETE FROM seats WHERE night = %s AND user_id = %s", (day, user["id"]))
    cur.execute("DELETE FROM signups WHERE night = %s AND user_id = %s", (day, user["id"]))
    return tonight()


def _my_table_today(user):
    cur = db.cursor()
    cur.execute("""SELECT t.* FROM seats s JOIN tables t ON t.id = s.table_id
                   WHERE s.user_id = %s AND s.night = %s""", (user["id"], now().date()))
    return cur.fetchone()


@app.post("/api/unlock")
@login_required
def unlock():
    """Scan (or type) the code on the table card to reveal the next stop."""
    user = me()
    table = _my_table_today(user)
    if not table:
        return fail("You don't have a table tonight.")
    if table["unlocked"] >= 3:
        return fail("All three stops are already revealed.")
    if now() < night.at(table["night"], night.START):
        return fail("The night starts at 6:30 PM. Codes work from then on.")
    raw = (request.get_json(force=True).get("code") or "").strip().upper()
    code = raw.split(":")[-1]  # QR payload is MESA:<table>:<code>
    if code != table["codes"][table["unlocked"] - 1]:
        return fail("That code doesn't match your table. Check the card and try again.")
    db.cursor().execute("UPDATE tables SET unlocked = unlocked + 1 WHERE id = %s",
                        (table["id"],))
    return tonight()


CHECKIN_METERS = 250


@app.post("/api/checkin")
@login_required
def checkin():
    """I'm at the meeting place. If the phone shares its location we check the distance;
    the coordinates themselves are not stored."""
    user = me()
    table = _my_table_today(user)
    if not table:
        return fail("You don't have a table tonight.")
    t = now()
    when = night.times(table["night"])
    if not when["checkin_from"] <= t < when["wrap"]:
        return fail("Check-in opens at 5:45 PM.")
    data = request.get_json(silent=True) or {}
    meet = table["stops"][0]
    if data.get("lat") is not None:
        try:
            away = places.km(float(data["lat"]), float(data["lng"]), meet["lat"], meet["lng"]) * 1000
        except (KeyError, TypeError, ValueError):
            return fail("Couldn't read your location.")
        if away > CHECKIN_METERS and not DEMO:
            return fail(f"You're about {away / 1000:.1f} km from {meet['name']}. "
                        "Check in when you get there.")
    cur = db.cursor()
    cur.execute("""UPDATE seats SET arrived_at = %s, late_by = NULL
                   WHERE night = %s AND user_id = %s AND arrived_at IS NULL RETURNING 1""",
                (t, table["night"], user["id"]))
    if cur.fetchone():
        night.system_message(cur, table["id"], user["id"], f"{user['first_name']} is at {meet['name']}")
    return tonight()


@app.post("/api/running-late")
@login_required
def running_late():
    user = me()
    table = _my_table_today(user)
    if not table:
        return fail("You don't have a table tonight.")
    try:
        minutes = int((request.get_json(force=True) or {}).get("minutes"))
    except (TypeError, ValueError):
        minutes = 0
    if minutes not in (5, 10, 15, 30):
        return fail("Pick how late you'll be.")
    cur = db.cursor()
    cur.execute("""UPDATE seats SET late_by = %s
                   WHERE night = %s AND user_id = %s AND arrived_at IS NULL RETURNING 1""",
                (minutes, table["night"], user["id"]))
    if not cur.fetchone():
        return fail("You've already checked in.")
    night.system_message(cur, table["id"], user["id"],
                         f"{user['first_name']} is running about {minutes} min late")
    return tonight()


@app.post("/api/after-vote")
@login_required
def after_vote():
    """Vote for what the table does after the last stop (one vote each, can change)."""
    user = me()
    data = request.get_json(force=True)
    table_id = int(data.get("table_id") or 0)
    if user["id"] not in _member_ids(table_id):
        abort(404)
    after = _table_payload(table_id, user, now())["after"]
    if not after:
        return fail("Check in at the meeting place to see after-dinner ideas.")
    pick = data.get("pick")
    cur = db.cursor()
    if not pick:
        cur.execute("DELETE FROM after_votes WHERE table_id = %s AND user_id = %s",
                    (table_id, user["id"]))
    elif pick in {i["name"] for i in after["ideas"]}:
        cur.execute("""INSERT INTO after_votes VALUES (%s, %s, %s)
                       ON CONFLICT (table_id, user_id) DO UPDATE SET pick = EXCLUDED.pick""",
                    (table_id, user["id"], pick))
    else:
        return fail("Pick one of the ideas.")
    return jsonify(after=_table_payload(table_id, user, now())["after"])


@app.get("/api/table-card")
@login_required
def table_card():
    """Demo only: shows the code a partner venue would put on the table."""
    if not DEMO:
        abort(404)
    table = _my_table_today(me())
    if not table or table["unlocked"] >= 3:
        return fail("No card to show right now.")
    code = table["codes"][table["unlocked"] - 1]
    return jsonify(code=code, payload=f"MESA:{table['id']}:{code}",
                   stop=table["stops"][table["unlocked"] - 1]["name"],
                   reveals=table["unlocked"] + 1)


# ---------- people, safety, social ----------

@app.get("/api/people/<int:uid>")
@login_required
def person(uid):
    viewer = me()
    if uid not in tablemates(viewer["id"]):
        abort(404)
    return jsonify(card(get_user(uid), viewer))


@app.post("/api/block")
@login_required
def block():
    uid = int(request.get_json(force=True)["user_id"])
    if uid not in tablemates(session["uid"]):
        abort(404)
    db.cursor().execute("INSERT INTO blocks VALUES (%s, %s) ON CONFLICT DO NOTHING",
                        (session["uid"], uid))
    return jsonify(ok=True)


@app.delete("/api/block/<int:uid>")
@login_required
def unblock(uid):
    db.cursor().execute("DELETE FROM blocks WHERE blocker = %s AND blocked = %s",
                        (session["uid"], uid))
    return blocks()


@app.get("/api/blocks")
@login_required
def blocks():
    cur = db.cursor()
    cur.execute("""SELECT u.id, u.first_name FROM blocks b JOIN users u ON u.id = b.blocked
                   WHERE b.blocker = %s ORDER BY u.first_name""", (session["uid"],))
    return jsonify(blocked=cur.fetchall())


@app.post("/api/report")
@login_required
def report():
    data = request.get_json(force=True)
    uid = int(data["user_id"])
    if uid not in tablemates(session["uid"]) or data.get("reason") not in REPORT_REASONS:
        return fail("Pick a reason.")
    cur = db.cursor()
    cur.execute("INSERT INTO reports (reporter, reported, table_id, reason, details) "
                "VALUES (%s, %s, %s, %s, %s)",
                (session["uid"], uid, data.get("table_id"), data["reason"],
                 (data.get("details") or "")[:1000]))
    if data.get("block"):
        cur.execute("INSERT INTO blocks VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (session["uid"], uid))
    return jsonify(ok=True)


def _member_ids(table_id):
    cur = db.cursor()
    cur.execute("SELECT user_id FROM seats WHERE table_id = %s", (table_id,))
    return {r["user_id"] for r in cur.fetchall()}


@app.post("/api/feedback")
@login_required
def feedback():
    data = request.get_json(force=True)
    table_id = int(data["table_id"])
    members = _member_ids(table_id)
    if session["uid"] not in members:
        abort(404)
    rating = int(data.get("rating") or 0)
    if not 1 <= rating <= 5:
        return fail("Pick a rating from 1 to 5.")
    again = [int(i) for i in data.get("dine_again", []) if int(i) in members]
    scores = {}
    for key, value in (data.get("scores") or {}).items():
        if key in SCORE_KEYS and str(value).isdigit() and 1 <= int(value) <= 5:
            scores[key] = int(value)
    db.cursor().execute(
        """INSERT INTO feedback (table_id, user_id, rating, stop_likes, dine_again, comment, scores)
           VALUES (%s, %s, %s, %s, %s, %s, %s)
           ON CONFLICT (table_id, user_id) DO UPDATE SET rating = EXCLUDED.rating,
             stop_likes = EXCLUDED.stop_likes, dine_again = EXCLUDED.dine_again,
             comment = EXCLUDED.comment, scores = EXCLUDED.scores""",
        (table_id, session["uid"], rating, [bool(x) for x in data.get("stop_likes", [])][:3],
         again, (data.get("comment") or "")[:1000], night._json(scores)))
    return jsonify(ok=True)


@app.get("/api/rate-pending")
@login_required
def rate_pending():
    """The last night you haven't rated yet (from 9:30 PM that night, for a week)."""
    user = me()
    t = now()
    cur = db.cursor()
    cur.execute("""SELECT s.table_id, s.night FROM seats s
                   WHERE s.user_id = %s AND s.table_id IS NOT NULL AND NOT s.rate_later
                   AND s.night BETWEEN %s AND %s
                   AND NOT EXISTS (SELECT 1 FROM feedback f WHERE f.table_id = s.table_id
                                   AND f.user_id = s.user_id)
                   ORDER BY s.night DESC LIMIT 1""",
                (user["id"], t.date() - timedelta(days=7), t.date()))
    row = cur.fetchone()
    if not row or t < night.times(row["night"])["wrap"]:
        return jsonify(table=None)
    return jsonify(table=_table_payload(row["table_id"], user, t))


@app.post("/api/rate-later")
@login_required
def rate_later():
    """Stop asking. You can still rate it from My nights."""
    table_id = int(request.get_json(force=True).get("table_id") or 0)
    db.cursor().execute("UPDATE seats SET rate_later = TRUE WHERE table_id = %s AND user_id = %s",
                        (table_id, session["uid"]))
    return jsonify(ok=True)


@app.post("/api/connect")
@login_required
def connect():
    """Pick who you'd like to keep in touch with. Handles show only when both pick."""
    data = request.get_json(force=True)
    table_id = int(data["table_id"])
    members = _member_ids(table_id)
    if session["uid"] not in members:
        abort(404)
    cur = db.cursor()
    cur.execute("DELETE FROM connects WHERE table_id = %s AND from_user = %s",
                (table_id, session["uid"]))
    for uid in {int(i) for i in data.get("user_ids", [])} & (members - {session["uid"]}):
        cur.execute("INSERT INTO connects VALUES (%s, %s, %s)", (table_id, session["uid"], uid))
    return jsonify(ok=True)


@app.get("/api/nights")
@login_required
def nights():
    user = me()
    t = now()
    cur = db.cursor()
    cur.execute("""SELECT night FROM signups WHERE user_id = %s AND night >= %s
                   AND night NOT IN (SELECT night FROM seats WHERE user_id = %s)
                   ORDER BY night""", (user["id"], t.date(), user["id"]))
    upcoming = [r["night"].isoformat() for r in cur.fetchall()]
    cur.execute("""SELECT night, table_id FROM seats WHERE user_id = %s
                   ORDER BY night DESC LIMIT 30""", (user["id"],))
    past = []
    for r in cur.fetchall():
        if r["table_id"]:
            past.append(_table_payload(r["table_id"], user, t))
        else:
            past.append({"night": r["night"].isoformat(), "not_seated": True})
    return jsonify(upcoming=upcoming, past=past)


# ---------- group chat ----------

def _chat_rows(table_id, viewer, after=0):
    cur = db.cursor()
    cur.execute("""SELECT m.id, m.user_id, m.body, m.kind, m.created_at, u.first_name, u.is_sample
                   FROM messages m JOIN users u ON u.id = m.user_id
                   WHERE m.table_id = %s AND m.id > %s
                   AND m.user_id NOT IN (SELECT blocked FROM blocks WHERE blocker = %s)
                   ORDER BY m.id LIMIT 300""", (table_id, after, viewer))
    return [{"id": r["id"], "user_id": r["user_id"], "first_name": r["first_name"],
             "sample": r["is_sample"], "body": r["body"], "at": r["created_at"].isoformat(),
             "mine": r["user_id"] == viewer, "kind": r["kind"]} for r in cur.fetchall()]


@app.get("/api/tables/<int:table_id>/messages")
@login_required
def messages(table_id):
    if session["uid"] not in _member_ids(table_id):
        abort(404)
    return jsonify(messages=_chat_rows(table_id, session["uid"], int(request.args.get("after", 0))))


@app.post("/api/tables/<int:table_id>/messages")
@login_required
def send_message(table_id):
    if session["uid"] not in _member_ids(table_id):
        abort(404)
    body = (request.get_json(force=True).get("body") or "").strip()[:500]
    if not body:
        return fail("Write a message first.")
    db.cursor().execute("INSERT INTO messages (table_id, user_id, body) VALUES (%s, %s, %s)",
                        (table_id, session["uid"], body))
    return jsonify(messages=_chat_rows(table_id, session["uid"],
                                       int(request.get_json(force=True).get("after", 0))))


# ---------- map ----------

@app.get("/api/map")
@login_required
def explore_map():
    user = me()
    hood = places.HOOD_BY_NAME.get(user["neighborhood"])
    hub = user["hub"] if user["hub"] is not None else 1
    return jsonify(center={"lat": hood["lat"], "lng": hood["lng"]} if hood else places.HUBS[hub],
                   neighborhood=user["neighborhood"], area=places.HUBS[hub]["name"],
                   spots=places.map_spots(hub))


# ---------- example table ----------

EXAMPLE_CHAT = [
    (1, "Hi all! Excited for tonight 🙌"),
    (2, "Hey! First time doing one of these. See you at {stop}?"),
    (0, "Hi everyone! I'll be there right at 6:30."),
    (3, "Same. Anyone been to {stop} before?"),
    (1, "Not yet, but I hear the small plates are great."),
]


@app.get("/api/example")
@login_required
def example_table():
    """A made-up table of sample travelers, so people can see what a set table looks like."""
    user = me()
    hub = user["hub"] if user["hub"] is not None else 1
    cur = db.cursor()
    cur.execute("""SELECT * FROM users WHERE is_sample ORDER BY (hub = %s) DESC,
                   (pool = %s) DESC, abs(age - %s), id LIMIT 4""",
                (hub, user["pool"], user["age"] or 30))
    people = cur.fetchall()
    when = night.times(now().date())
    clock = [when["start"], when["stop2"], when["stop3"]]
    stops = places.pick_stops(hub, user["id"], (), user["plan"])
    shown = []
    for i, s in enumerate(stops):
        item = {"n": i + 1, "course": s["course"], "time": clock[i].isoformat(),
                "walk": s.get("walk"), "unlocked": i == 0}
        if i == 0:
            item.update(s)
            item["icebreakers"] = night.icebreakers(user["id"], 0)
        shown.append(item)
    chat = []
    for k, (who, text) in enumerate(EXAMPLE_CHAT):
        p = user if who == 0 else people[(who - 1) % len(people)]
        chat.append({"id": k + 1, "user_id": p["id"], "first_name": p["first_name"],
                     "sample": p["is_sample"], "body": text.format(stop=stops[0]["name"]),
                     "at": when["match_at"].isoformat(), "mine": who == 0, "kind": "chat"})
    return jsonify({
        "id": 0, "example": True, "night": when["start"].date().isoformat(),
        "area": places.HUBS[hub]["name"], "plan": places.PLANS[user["plan"]]["name"],
        "hub": hub, "note": "Example table: these are sample travelers", "unlocked": 1,
        "stops": shown, "people": [card(p, user) for p in people], "me": card(user, user),
        "size": len(people) + 1, "wrap_open": False, "feedback": False, "connects": [],
        "meet": {"name": stops[0]["name"], "address": stops[0]["address"], "lat": stops[0]["lat"],
                 "lng": stops[0]["lng"], "time": when["start"].isoformat()},
        "after": {"ideas": places.after_ideas(hub, user["plan"], stops[0],
                                              [s["name"] for s in stops], user["id"]),
                  "mine": None, "top": None},
        "checkin_open": False, "joined_late": False,
        "chat": chat,
    })


# ---------- demo clock ----------

@app.post("/api/demo/clock")
@login_required
def demo_clock():
    if not DEMO:
        abort(404)
    target = request.get_json(force=True).get("at")
    if not target:
        session.pop("demo_offset", None)
    else:
        real = datetime.now(night.NYC)
        hh, mm = (int(x) for x in target.split(":"))
        want = datetime.combine(real.date(), time(hh, mm), tzinfo=night.NYC)
        session["demo_offset"] = (want - real).total_seconds()
    return tonight()


@app.post("/api/demo/reset")
@login_required
def demo_reset():
    """Demo only: clear today's tables so tonight can be run again."""
    if not DEMO:
        abort(404)
    day = now().date()
    cur = db.cursor()
    cur.execute("DELETE FROM tables WHERE night = %s", (day,))
    cur.execute("DELETE FROM seats WHERE night = %s", (day,))
    cur.execute("DELETE FROM nights WHERE night = %s", (day,))
    session.pop("demo_offset", None)
    return tonight()


# ---------- frontend ----------

@app.errorhandler(401)
def unauthorized(_e):
    return fail("Please log in.", 401)


@app.errorhandler(404)
def not_found(_e):
    if request.path.startswith("/api/"):
        return fail("Not found.", 404)
    return send_from_directory(DIST, "index.html")


@app.get("/")
@app.get("/<path:path>")
def frontend(path="index.html"):
    if os.path.isfile(os.path.join(DIST, path)):
        return send_from_directory(DIST, path)
    return send_from_directory(DIST, "index.html")


db.init(DEMO)

if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", 5001)), debug=True)
