# MESA

> **Moved.** MESA now lives in https://github.com/Krish102305/AiProjectTeam- (branch `main`),
> and the live site deploys from there. This repo is an old copy: don't edit it.

Progressive dinners for travelers in New York.

**The day:**
- **By 6:00 AM**, join.
- **At 6:30 AM** (12 hours before dinner), you're seated with 4–6 fellow travelers. The
  **meeting place** (stop 1) is set and a group chat opens.
- **Decided later?** Join until 5:30 PM. You're seated as soon as a nearby table of 4 has a
  free seat (making it 5), or as soon as 4 late joiners who fit together can start a new one.
- **From 5:45 PM**, check in at the meeting place, or tap "running late". Your table sees
  who's there, and you get **after-dinner ideas** nearby to vote on.
- **At 6:30 PM**, you walk three stops together. Each next stop is revealed by scanning the
  QR code on the table.
- **After the night**, the app asks you to rate it: overall, food, company, route and value,
  each stop, and who you'd like to keep in touch with.

Features: accounts and onboarding, profile with photo and Instagram/Facebook,
privacy switches, "Find a table" preferences (what you'd like to do + age range),
late joining, meeting place with check-in and arrivals, after-dinner votes, add to
calendar, group chat, QR reveals, interactive map, report/block, mutual contact swap,
ratings with a prompt after the night, browser notifications, My nights, and an
example table.

This is a separate app built on the team's v2 traveler-pool model
(`model/pools.py`, copied unchanged from the AiProjectTeam- repo). The model runs
**only on the server**: the browser never sees pools or centroids.

## How it fits together

```
Phone browser (React, built by Vite)
      │ JSON + login cookie
Flask (app.py) ── model/pools.py   v2 K-Means pools (age, drinks, smokes, diet, languages)
      │           matching.py      pools + rules → tables of 4–6
      │           night.py         the evening clock, matching at 5:45, QR codes
      │           places.py        neighborhoods, areas, sample stops
Postgres (schema.sql)
```

| File | What it does |
|---|---|
| `app.py` | Every API route: accounts, profile, privacy, tonight, unlock, safety, feedback |
| `matching.py` | Seats people: same area + same pool first, no blocked pairs, budgets within one level, mixed genders, clash check |
| `night.py` | Times of the night, runs matching once at 5:45 PM, unlock codes, icebreakers |
| `places.py` | Location → neighborhood (coordinates are never stored), picks 3 walkable stops |
| `db.py` | Postgres connection, runs `schema.sql`, seeds demo travelers |
| `frontend/src` | The mobile app: `Tonight.jsx`, `Nights.jsx`, `Profile.jsx`, `Onboarding.jsx` |
| `scripts/build_data.py` | Builds `data/neighborhoods.json` and `data/stops.json` from the team's NYC inspections CSV |

## Matching rules

1. The v2 model puts each person in one of 5 pools when they save their profile.
2. At 6:30 AM, people who joined are grouped by area (13 areas across the five boroughs) and pool.
3. Hard rules: blocked pairs never sit together; everyone's age range is respected both ways;
   budgets within one level; strict diets get a fitting main course.
4. People who picked the same kind of night (Classic dinner, Bar hop, Food crawl, Alcohol-free)
   sit together first; the table's plan decides which kinds of stops it gets.
5. Swaps mix genders and avoid the team's clash rules where possible.

**Too few people** (agreed policy, in order): widen to neighboring areas → allow the
next-closest pool → (demo only) fill seats with labeled sample travelers → allow a
table of 3 → otherwise "not enough travelers nearby tonight" with a one-tap "join tomorrow".

## Privacy

- Tablemates see only your first name plus the fields you switch on (default: photo and interests).
- Only people who shared a table with you can open your profile or photo.
- Location is turned into a neighborhood name; coordinates are never saved.
- Instagram/Facebook are hidden unless you switch them on, or you and a tablemate both choose to stay in touch.
- Only people at your table can read its group chat; messages from people you blocked are hidden.
- On the map, a locked stop is only shown as a circle around the current stop.
- Delete account removes everything about you.

## Run it locally

```bash
cp .env.example .env          # then fill in DATABASE_URL and SECRET_KEY
pip install -r requirements.txt
cd frontend && npm install && npm run build && cd ..
python app.py                 # http://localhost:5001
```

You need Postgres running and a database for `DATABASE_URL` (e.g. `createdb mesa`).
The tables and sample travelers are created on first start.

**Pulled an older version of this repo?** The frontend's packages changed, so reinstall them
or Vite fails with `Failed to resolve import "leaflet/dist/leaflet.css"`:

```bash
cd frontend && rm -rf node_modules && npm install
```

For frontend work, run `python app.py` and `cd frontend && npm run dev` (Vite proxies `/api`).

Tests (use a throwaway database: the API test wipes it):

```bash
DATABASE_URL=postgresql://.../mesa_test python -m pytest -q
```

## Demo mode

`DEMO_MODE=1` adds a **demo clock** (jump to 6:31 AM, 7:31 PM, …), 400 clearly
labeled **sample travelers** (from the team's travelers data, invented first names),
about 250 of whom join every night (`DEMO_CROWD=0` turns that off) and say hi in the
group chat, and an on-screen **table card** with the QR code a partner venue would
show. Leave it off in production.

## Not built (by design)

Swiping, voting, fees, premium, partner dashboard and payments. ID check is a
placeholder. Stops are real NYC restaurants (grade A in city inspection data), shown as
"sample stops": they are not partners and nothing is reserved.
