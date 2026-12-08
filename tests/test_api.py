"""Full-night API test against a real Postgres (DATABASE_URL must point at a test DB)."""
import os

import psycopg2
import pytest

os.environ.setdefault("SECRET_KEY", "test")
os.environ["DEMO_MODE"] = "1"
os.environ["DEMO_CROWD"] = "0"  # test_crowd turns it on itself


@pytest.fixture(scope="module")
def app():
    conn = psycopg2.connect(os.environ["DATABASE_URL"])
    with conn, conn.cursor() as cur:
        cur.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
    conn.close()
    import app as mesa
    return mesa.app


def make_user(app, email, **profile):
    c = app.test_client()
    assert c.post("/api/signup", json={"email": email, "password": "longenough"}).status_code == 200
    base = dict(first_name=email.split("@")[0].title(), age=29, gender="woman",
                n_languages=2, drinks=2, smokes=0, diet_strict=0, budget=2,
                neighborhood="East Village", interests=["Coffee", "Film", "Books"],
                home_city="Lisbon", bio="Secret bio", instagram="@" + email[:3])
    base.update(profile)
    r = c.put("/api/me", json=base)
    assert r.status_code == 200 and r.get_json()["user"]["onboarded"]
    return c


def test_a_whole_night(app):
    ana = make_user(app, "ana@x.com", share=["interests"])
    ben = make_user(app, "ben@x.com", gender="man", interests=["Film", "Sports"],
                    share=["interests", "bio", "photo"])
    # the pool is never sent to the browser
    assert "pool" not in ana.get("/api/me").get_json()["user"]

    for c in (ana, ben):
        c.post("/api/demo/reset")
        c.post("/api/demo/clock", json={"at": "05:00"})
        r = c.post("/api/tonight/join").get_json()
        assert r["joined"] and r["stage"] == "open"

    r = ana.post("/api/demo/clock", json={"at": "06:31"}).get_json()
    assert r["stage"] == "seated"
    table = r["table"]
    assert table["unlocked"] == 1 and table["stops"][0]["name"]
    assert "name" not in table["stops"][1]  # stop 2 is still a secret
    assert table["size"] == 5  # 2 real + 3 labeled sample travelers

    people = {p["first_name"]: p for p in table["people"]}
    b = people["Ben"]
    assert b["bio"] == "Secret bio" and b["in_common"] == ["Film"]
    assert "age" not in b and "home_city" not in b and "instagram" not in b
    assert all(p["sample"] for n, p in people.items() if n != "Ben")
    # Ana shares interests only: Ben can't see her bio, age or city
    ana_card = [p for p in ben.post("/api/demo/clock", json={"at": "06:35"}).get_json()["table"]["people"]
                if p["first_name"] == "Ana"][0]
    assert set(ana_card) == {"id", "first_name", "sample", "interests", "in_common", "status"}

    # codes work from 6:30, and only the right one
    assert ana.post("/api/unlock", json={"code": "WRONG1"}).status_code == 400
    ana.post("/api/demo/clock", json={"at": "19:31"})
    assert ana.post("/api/unlock", json={"code": "WRONG1"}).status_code == 400
    card = ana.get("/api/table-card").get_json()
    r = ana.post("/api/unlock", json={"code": card["payload"]}).get_json()
    assert r["table"]["unlocked"] == 2 and r["table"]["stops"][1]["name"]
    card = ana.get("/api/table-card").get_json()
    r = ana.post("/api/unlock", json={"code": card["code"].lower()}).get_json()
    assert r["table"]["unlocked"] == 3 and r["table"]["wrap_open"]

    # contact swap: handles only after both say yes
    tid = r["table"]["id"]
    ben_id = people["Ben"]["id"]
    ana_me = r["table"]["me"]["id"]
    ana.post("/api/connect", json={"table_id": tid, "user_ids": [ben_id]})
    r = ana.get("/api/tonight").get_json()
    assert "instagram" not in [p for p in r["table"]["people"] if p["id"] == ben_id][0]
    ben.post("/api/connect", json={"table_id": tid, "user_ids": [ana_me]})
    r = ana.get("/api/tonight").get_json()
    assert [p for p in r["table"]["people"] if p["id"] == ben_id][0]["instagram"] == "ben"

    assert ana.post("/api/feedback", json={"table_id": tid, "rating": 5,
                                           "stop_likes": [True, True, False]}).status_code == 200
    assert ana.post("/api/block", json={"user_id": ben_id}).status_code == 200
    assert ana.get("/api/blocks").get_json()["blocked"][0]["first_name"] == "Ben"
    nights = ana.get("/api/nights").get_json()
    assert nights["past"][0]["id"] == tid


def test_strangers_see_nothing(app):
    eve = make_user(app, "eve@x.com")
    other = make_user(app, "zed@x.com")
    zed_id = other.get("/api/me").get_json()["user"]["id"]
    assert eve.get(f"/api/people/{zed_id}").status_code == 404
    assert eve.get(f"/api/photo/{zed_id}").status_code == 404
    assert eve.post("/api/block", json={"user_id": zed_id}).status_code == 404
    assert app.test_client().get("/api/tonight").status_code == 401


def test_rules(app):
    c = app.test_client()
    assert c.post("/api/signup", json={"email": "kid@x.com", "password": "longenough"}).status_code == 200
    assert c.put("/api/me", json={"age": 16}).status_code == 400
    assert c.post("/api/signup", json={"email": "kid@x.com", "password": "longenough"}).status_code == 400
    assert c.post("/api/login", json={"email": "kid@x.com", "password": "nope"}).status_code == 401
    assert c.post("/api/location", json={"lat": 51.5, "lng": -0.12}).get_json() == {"in_nyc": False}
    r = c.post("/api/location", json={"lat": 40.7265, "lng": -73.9815}).get_json()
    assert r["neighborhood"] == "East Village"
    assert c.delete("/api/me").status_code == 200
    assert c.post("/api/login", json={"email": "kid@x.com", "password": "longenough"}).status_code == 401


def test_crowd_of_sample_travelers(app):
    import app as mesa
    mesa.CROWD = True
    try:
        solo = make_user(app, "solo@x.com")
        solo.post("/api/demo/reset")
        r = solo.post("/api/demo/clock", json={"at": "05:00"}).get_json()
        assert r["nearby_count"] > 5  # sample travelers joined in this area
        solo.post("/api/tonight/join")
        r = solo.post("/api/demo/clock", json={"at": "06:31"}).get_json()
        t = r["table"]
        assert r["stage"] == "seated" and 4 <= t["size"] <= 6
        assert "filled" not in (t["note"] or "")  # seated from the crowd by the model
        assert all(p["sample"] for p in t["people"] if p["first_name"] not in ("Ana", "Ben", "Eve", "Zed"))
    finally:
        mesa.CROWD = False


def test_chat_prefs_map_example(app):
    import app as mesa
    mesa.CROWD = True
    try:
        c = make_user(app, "chat@x.com", age=30)
        # preferences for the night
        assert c.put("/api/me", json={"age_min": 40, "age_max": 30}).status_code == 400
        assert c.put("/api/me", json={"instagram": "not a handle!"}).status_code == 400
        u = c.put("/api/me", json={"age_min": 25, "age_max": 40, "plan": "bars",
                                   "instagram": "https://instagram.com/chat.person/",
                                   "facebook": "@chatperson"}).get_json()["user"]
        assert (u["age_min"], u["age_max"], u["plan"], u["instagram"]) == (25, 40, "bars", "chat.person")
        c.post("/api/demo/reset")
        c.post("/api/demo/clock", json={"at": "05:00"})
        c.post("/api/tonight/join")
        t = c.post("/api/demo/clock", json={"at": "06:31"}).get_json()["table"]
        ages = [p["age"] for p in t["people"] if "age" in p]
        assert all(25 <= a <= 40 for a in ages)
        assert t["stops"][1]["hint"]["radius"] >= 350 and "name" not in t["stops"][1]
        # chat: sample travelers said hi, members can post, strangers can't read
        msgs = c.get(f"/api/tables/{t['id']}/messages").get_json()["messages"]
        assert msgs and all(m["sample"] for m in msgs)
        r = c.post(f"/api/tables/{t['id']}/messages", json={"body": "See you all at 6:30!",
                                                            "after": msgs[-1]["id"]}).get_json()
        assert r["messages"][-1]["mine"] and r["messages"][-1]["body"] == "See you all at 6:30!"
        stranger = make_user(app, "nosy@x.com")
        assert stranger.get(f"/api/tables/{t['id']}/messages").status_code == 404
        assert stranger.post(f"/api/tables/{t['id']}/messages", json={"body": "hi"}).status_code == 404
        # map and example table
        m = c.get("/api/map").get_json()
        assert m["neighborhood"] == "East Village" and len(m["spots"]) > 50
        ex = stranger.get("/api/example").get_json()
        assert ex["example"] and len(ex["people"]) == 4 and ex["chat"] and ex["stops"][0]["name"]
        assert all(p["sample"] for p in ex["people"])
    finally:
        mesa.CROWD = False


def test_late_join_gets_seated(app):
    import app as mesa
    mesa.CROWD = True
    try:
        early = make_user(app, "early@x.com")
        early.post("/api/demo/reset")
        early.post("/api/demo/clock", json={"at": "05:00"})
        early.post("/api/tonight/join")
        assert early.post("/api/demo/clock", json={"at": "06:31"}).get_json()["stage"] == "seated"
        # someone decides at noon: still "tonight", and seated as soon as a table fits
        late = make_user(app, "late@x.com")
        r = late.post("/api/demo/clock", json={"at": "12:00"}).get_json()
        assert r["stage"] == "late_open" and r["is_today"]
        r = late.post("/api/tonight/join").get_json()
        assert r["stage"] == "seated" and r["table"]["joined_late"]
        assert 4 <= r["table"]["size"] <= 6
        assert r["table"]["meet"]["name"] == r["table"]["stops"][0]["name"]
        # after 5:30 PM joining moves to tomorrow
        other = make_user(app, "toolate@x.com")
        r = other.post("/api/demo/clock", json={"at": "18:00"}).get_json()
        assert r["stage"] == "open" and not r["is_today"]
    finally:
        mesa.CROWD = False


def test_waiting_list_rules(app):
    """Outside demo mode: 4 waiting people make a table, a 5th joins it, a 6th waits."""
    import datetime
    import night
    import db as mesadb
    day = datetime.date(2031, 1, 7)
    ids = []
    for i in range(6):
        c = make_user(app, f"wait{i}@x.com", gender=["woman", "man"][i % 2])
        ids.append(c.get("/api/me").get_json()["user"]["id"])
    conn = mesadb.connect()
    with conn, conn.cursor() as cur:
        def wait(uid):
            cur.execute("INSERT INTO seats (night, user_id, table_id, joined_late) VALUES (%s, %s, NULL, TRUE)",
                        (day, uid))
            return night.place_waiting(cur, day, False)
        assert wait(ids[0]) == [] and wait(ids[1]) == [] and wait(ids[2]) == []
        assert sorted(wait(ids[3])) == sorted(ids[:4])      # 4 people: a new table
        assert wait(ids[4]) == [ids[4]]                      # joins that table -> 5
        assert wait(ids[5]) == []                            # never more than 5 for late joins
        cur.execute("SELECT count(*) AS n FROM seats WHERE night = %s AND table_id IS NOT NULL", (day,))
        assert cur.fetchone()["n"] == 5
        cur.execute("""SELECT body FROM messages m JOIN seats s ON s.table_id = m.table_id
                       WHERE s.user_id = %s AND m.kind = 'system'""", (ids[4],))
        assert cur.fetchone()["body"].endswith("joined the table")
    conn.close()


def test_meeting_place_after_plans_and_rating(app):
    c = make_user(app, "meet@x.com")
    c.post("/api/demo/reset")
    c.post("/api/demo/clock", json={"at": "05:00"})
    c.post("/api/tonight/join")
    t = c.post("/api/demo/clock", json={"at": "06:31"}).get_json()["table"]
    tid = t["id"]
    assert t["meet"]["address"] and t["after"] is None and not t["checkin_open"]
    assert c.post("/api/checkin").status_code == 400  # opens at 5:45 PM
    assert c.post("/api/after-vote", json={"table_id": tid, "pick": "x"}).status_code == 400
    # running late shows up for the table
    c.post("/api/demo/clock", json={"at": "18:20"})
    r = c.post("/api/running-late", json={"minutes": 10}).get_json()
    assert r["table"]["me"]["status"] == "late 10"
    # at the meeting place: after-dinner ideas, never one of tonight's stops
    r = c.post("/api/checkin", json={"lat": 40.7, "lng": -74.0}).get_json()
    t = r["table"]
    assert t["me"]["status"] == "here" and len(t["after"]["ideas"]) >= 3
    stops = {s.get("name") for s in t["stops"]}
    assert not stops & {i["name"] for i in t["after"]["ideas"]}
    pick = t["after"]["ideas"][0]["name"]
    a = c.post("/api/after-vote", json={"table_id": tid, "pick": pick}).get_json()["after"]
    assert a["mine"] == pick and a["top"] == pick
    msgs = c.get(f"/api/tables/{tid}/messages").get_json()["messages"]
    assert any(m["kind"] == "system" and "running about 10 min late" in m["body"] for m in msgs)
    assert any(m["kind"] == "system" and " is at " in m["body"] for m in msgs)
    # rating prompt: from 9:30 PM until rated
    assert c.get("/api/rate-pending").get_json()["table"] is None
    c.post("/api/demo/clock", json={"at": "21:31"})
    assert c.get("/api/rate-pending").get_json()["table"]["id"] == tid
    assert c.post("/api/feedback", json={"table_id": tid, "rating": 4,
                                         "scores": {"food": 5, "company": 4, "route": 3, "bogus": 2}}).status_code == 200
    assert c.get("/api/rate-pending").get_json()["table"] is None
