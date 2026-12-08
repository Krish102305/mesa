-- MESA database. Safe to run more than once.

CREATE TABLE IF NOT EXISTS users (
    id             SERIAL PRIMARY KEY,
    email          TEXT UNIQUE,              -- NULL for sample travelers
    password_hash  TEXT,
    is_sample      BOOLEAN NOT NULL DEFAULT FALSE,
    onboarded      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- profile
    first_name     TEXT,
    age            INT,
    gender         TEXT,                     -- woman, man, nonbinary, undisclosed
    home_city      TEXT,
    bio            TEXT,
    interests      TEXT[] NOT NULL DEFAULT '{}',
    photo          BYTEA,
    instagram      TEXT,                     -- shown if shared, or after a mutual swap
    facebook       TEXT,
    -- preferences (model inputs + matching rules)
    n_languages    INT,
    drinks         INT,
    smokes         INT,
    diet_type      TEXT NOT NULL DEFAULT 'none',
    diet_strict    INT NOT NULL DEFAULT 0,
    budget         INT NOT NULL DEFAULT 2,   -- 1 = $, 2 = $$, 3 = $$$
    age_min        INT NOT NULL DEFAULT 18,  -- who you'd like at your table
    age_max        INT NOT NULL DEFAULT 99,
    plan           TEXT NOT NULL DEFAULT 'classic',  -- what you'd like to do
    pool           INT,                      -- set by model/pools.py
    -- location: neighborhood only, never coordinates
    neighborhood   TEXT,
    hub            INT,
    -- settings
    share          TEXT[] NOT NULL DEFAULT '{photo,interests}',
    notify         BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS signups (
    night      DATE NOT NULL,
    user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (night, user_id)
);

CREATE TABLE IF NOT EXISTS nights (
    night      DATE PRIMARY KEY,
    matched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tables (
    id        SERIAL PRIMARY KEY,
    night     DATE NOT NULL,
    hub       INT NOT NULL,
    plan      TEXT NOT NULL DEFAULT 'classic',
    stops     JSONB NOT NULL,
    codes     TEXT[] NOT NULL,               -- unlock codes for stop 2 and stop 3
    unlocked  INT NOT NULL DEFAULT 1,        -- how many stops are revealed
    clash     BOOLEAN NOT NULL DEFAULT FALSE,
    note      TEXT
);

CREATE TABLE IF NOT EXISTS seats (
    night    DATE NOT NULL,
    user_id  INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    table_id INT REFERENCES tables(id) ON DELETE CASCADE,  -- NULL = not seated tonight
    PRIMARY KEY (night, user_id)
);

CREATE TABLE IF NOT EXISTS blocks (
    blocker INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (blocker, blocked)
);

CREATE TABLE IF NOT EXISTS reports (
    id         SERIAL PRIMARY KEY,
    reporter   INT REFERENCES users(id) ON DELETE SET NULL,
    reported   INT REFERENCES users(id) ON DELETE SET NULL,
    table_id   INT REFERENCES tables(id) ON DELETE SET NULL,
    reason     TEXT NOT NULL,
    details    TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS feedback (
    table_id    INT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating      INT NOT NULL,
    stop_likes  BOOLEAN[] NOT NULL DEFAULT '{}',
    dine_again  INT[] NOT NULL DEFAULT '{}',
    comment     TEXT,
    PRIMARY KEY (table_id, user_id)
);

-- "I'd like to keep in touch with this person." Mutual pairs see each other's socials.
CREATE TABLE IF NOT EXISTS connects (
    table_id  INT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    from_user INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user   INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (table_id, from_user, to_user)
);

CREATE TABLE IF NOT EXISTS messages (
    id         SERIAL PRIMARY KEY,
    table_id   INT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_table ON messages (table_id, id);

-- Upgrades for databases created by the first version.
ALTER TABLE users ADD COLUMN IF NOT EXISTS instagram TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS facebook TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS age_min INT NOT NULL DEFAULT 18;
ALTER TABLE users ADD COLUMN IF NOT EXISTS age_max INT NOT NULL DEFAULT 99;
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'classic';
ALTER TABLE users DROP COLUMN IF EXISTS contact_handle;
ALTER TABLE tables ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'classic';

-- Late joins, arrivals at the meeting place, after-dinner votes, richer ratings.
ALTER TABLE seats ADD COLUMN IF NOT EXISTS joined_late BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE seats ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ;   -- checked in at the meeting place
ALTER TABLE seats ADD COLUMN IF NOT EXISTS late_by INT;              -- "running late" (minutes)
ALTER TABLE seats ADD COLUMN IF NOT EXISTS rate_later BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'chat';  -- chat | system
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS scores JSONB NOT NULL DEFAULT '{}';

-- Each person's vote for what the table does after the last stop.
CREATE TABLE IF NOT EXISTS after_votes (
    table_id INT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
    user_id  INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pick     TEXT NOT NULL,
    PRIMARY KEY (table_id, user_id)
);
