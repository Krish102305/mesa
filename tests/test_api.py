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
    assert set(ana_card) == {"id", "first_name", "sample", "interests", "in_common"}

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
