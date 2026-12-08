# MESA

Progressive dinners for travelers in New York. Join by 5:30 PM, meet a table of
4–6 fellow travelers at 5:45 PM, and walk three stops: drinks, a main course and
dessert. Each next stop is revealed by scanning the QR code on the table.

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
2. At 5:45 PM, people who joined are grouped by area (13 areas across the five boroughs) and pool.
3. Hard rules: blocked pairs never sit together; budgets within one level; strict diets get a fitting main course.
4. Swaps mix genders and avoid the team's clash rules where possible.

**Too few people** (agreed policy, in order): widen to neighboring areas → allow the
next-closest pool → (demo only) fill seats with labeled sample travelers → allow a
table of 3 → otherwise "not enough travelers nearby tonight" with a one-tap "join tomorrow".

## Privacy

- Tablemates see only your first name plus the fields you switch on (default: photo and interests).
- Only people who shared a table with you can open your profile or photo.
- Location is turned into a neighborhood name; coordinates are never saved.
- Contact handles appear only when both people choose to stay in touch.
- Delete account removes everything about you.

## Run it locally

```bash
cp .env.example .env          # then fill in DATABASE_URL and SECRET_KEY
pip install -r requirements.txt
cd frontend && npm install && npm run build && cd ..
python app.py                 # http://localhost:5000
```

For frontend work, run `python app.py` and `cd frontend && npm run dev` (Vite proxies `/api`).

Tests (use a throwaway database: the API test wipes it):

```bash
DATABASE_URL=postgresql://.../mesa_test python -m pytest -q
```

## Demo mode

`DEMO_MODE=1` adds a **demo clock** (jump to 5:46 PM, 7:31 PM, …), 400 clearly
labeled **sample travelers** (from the team's travelers data, invented first names)
who fill empty seats, and an on-screen **table card** with the QR code a partner
venue would show. Leave it off in production.

## Not built (by design)

Group chat, swiping, voting, fees, premium, partner dashboard and payments. ID check is a
placeholder. Stops are real NYC restaurants (grade A in city inspection data), shown as
"sample stops": they are not partners and nothing is reserved.
