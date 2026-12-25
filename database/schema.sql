-- OFFBEAT — PostgreSQL schema (production target)
-- ---------------------------------------------------------------------------
-- The playable build runs an in-memory store for zero-config local play.
-- This schema is the production persistence layer with identical concepts:
-- run it with any migration tool (Prisma / Drizzle / plain psql) before
-- wiring server repositories to it. No credentials belong in the frontend.
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ---------- enums ----------
CREATE TYPE room_status      AS ENUM ('lobby','playing','finished','expired');
CREATE TYPE match_kind       AS ENUM ('points','survival');
CREATE TYPE difficulty_level AS ENUM ('easy','medium','hard','expert');
CREATE TYPE review_status    AS ENUM ('draft','unverified','verified','flagged','retired');
CREATE TYPE report_status    AS ENUM ('open','reviewing','actioned','dismissed');
CREATE TYPE member_role      AS ENUM ('host','player','spectator');

-- ---------- identity ----------
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         CITEXT UNIQUE,
  password_hash TEXT,                       -- NULL for OAuth-only accounts
  oauth_provider TEXT,
  oauth_subject  TEXT,
  display_name  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_banned     BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (oauth_provider, oauth_subject)
);

CREATE TABLE guest_sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash  TEXT NOT NULL UNIQUE,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '90 days'),
  user_agent  TEXT
);

CREATE TABLE player_profiles (
  user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp             INTEGER NOT NULL DEFAULT 0,
  level          INTEGER NOT NULL DEFAULT 1,
  games_played   INTEGER NOT NULL DEFAULT 0,
  games_won      INTEGER NOT NULL DEFAULT 0,
  rounds_played  INTEGER NOT NULL DEFAULT 0,
  correct_answers INTEGER NOT NULL DEFAULT 0,
  total_answers  INTEGER NOT NULL DEFAULT 0,
  unique_answers INTEGER NOT NULL DEFAULT 0,
  character_id   INTEGER NOT NULL DEFAULT 0,
  color          TEXT NOT NULL DEFAULT '#F33B24',
  accessory      TEXT NOT NULL DEFAULT 'none',
  daily_streak   INTEGER NOT NULL DEFAULT 0,
  daily_best     INTEGER,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE player_settings (
  user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sound          BOOLEAN NOT NULL DEFAULT TRUE,
  volume         NUMERIC(3,2) NOT NULL DEFAULT 0.6,
  humour         BOOLEAN NOT NULL DEFAULT TRUE,
  vibration      BOOLEAN NOT NULL DEFAULT TRUE,
  reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
  high_contrast  BOOLEAN NOT NULL DEFAULT FALSE,
  text_size      TEXT NOT NULL DEFAULT 'm' CHECK (text_size IN ('m','l','xl')),
  language       TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','hi','hinglish'))
);

-- ---------- characters & cosmetics ----------
CREATE TABLE characters (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  trait       TEXT NOT NULL,
  palette     TEXT NOT NULL DEFAULT '#F33B24'
);

CREATE TABLE cosmetics (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('accessory','color','frame'))
);

CREATE TABLE player_cosmetics (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cosmetic_id TEXT NOT NULL REFERENCES cosmetics(id) ON DELETE CASCADE,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, cosmetic_id)
);

-- ---------- rooms & matches ----------
CREATE TABLE rooms (
  code          TEXT PRIMARY KEY CHECK (char_length(code) = 6),
  host_user_id  UUID REFERENCES users(id) ON DELETE SET NULL,
  status        room_status NOT NULL DEFAULT 'lobby',
  mode          TEXT NOT NULL,
  settings      JSONB NOT NULL DEFAULT '{}'::jsonb,   -- rounds, timers, power-ups…
  password_hash TEXT,                                  -- NULL = open room
  daily_date    DATE,                                  -- set for daily rooms
  pack_id       UUID,                                  -- FK added below (packs declared later)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '2 hours'),
  last_activity TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX rooms_status_idx ON rooms (status, last_activity);

CREATE TABLE room_members (
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  guest_id  UUID REFERENCES guest_sessions(id) ON DELETE SET NULL,
  role      member_role NOT NULL DEFAULT 'player',
  is_bot    BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at   TIMESTAMPTZ,
  PRIMARY KEY (room_code, COALESCE(user_id::text, guest_id::text, gen_random_uuid()::text))
);
CREATE INDEX room_members_user_idx ON room_members (user_id);

CREATE TABLE matches (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code     TEXT NOT NULL REFERENCES rooms(code),
  kind          match_kind NOT NULL DEFAULT 'points',
  mode          TEXT NOT NULL,
  seed          BIGINT NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ,
  daily_date    DATE
);

CREATE TABLE match_participants (
  match_id    UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  guest_id    UUID REFERENCES guest_sessions(id) ON DELETE SET NULL,
  character_id INTEGER NOT NULL DEFAULT 0,
  is_bot      BOOLEAN NOT NULL DEFAULT FALSE,
  is_spectator BOOLEAN NOT NULL DEFAULT FALSE,
  score       INTEGER NOT NULL DEFAULT 0,
  lives       INTEGER NOT NULL DEFAULT 3,
  eliminated  BOOLEAN NOT NULL DEFAULT FALSE,
  correct     INTEGER NOT NULL DEFAULT 0,
  answers     INTEGER NOT NULL DEFAULT 0,
  uniques     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, COALESCE(user_id::text, guest_id::text, gen_random_uuid()::text))
);

CREATE TABLE rounds (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id   UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  round_index INTEGER NOT NULL,
  mode       TEXT NOT NULL,
  question_id TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at   TIMESTAMPTZ,
  UNIQUE (match_id, round_index)
);

CREATE TABLE submissions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id    UUID NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  is_bot      BOOLEAN NOT NULL DEFAULT FALSE,
  payload     JSONB NOT NULL,                 -- answer text / cells / order / placard id
  canonical   TEXT,                           -- resolved canonical answer (reveal-time)
  is_correct  BOOLEAN,
  points      INTEGER NOT NULL DEFAULT 0,
  elapsed_ms  INTEGER,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (round_id, user_id, is_bot)          -- one locked answer per player per round*
);
-- * Chain Reaction and Pixel Panic write multiple rows per player; for those
--   modes the application layer uses sub-round payloads instead of this table's
--   uniqueness (enforce via a partial unique index per mode if desired).

CREATE TABLE score_events (
  id          BIGSERIAL PRIMARY KEY,
  match_id    UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  round_id    UUID REFERENCES rounds(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  delta       INTEGER NOT NULL,
  reason      TEXT NOT NULL,                  -- 'odd-unique','speed-correct','powerup-double',…
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX score_events_match_idx ON score_events (match_id, created_at);

-- ---------- questions ----------
CREATE TABLE categories (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE
);

CREATE TABLE questions (
  id              TEXT PRIMARY KEY,           -- stable generator id, e.g. 'fact-…'/'odd-Country-A'
  mode            TEXT NOT NULL,
  category_id     INTEGER REFERENCES categories(id),
  difficulty      difficulty_level NOT NULL DEFAULT 'medium',
  prompt          TEXT NOT NULL,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,  -- valid banks, options, numeric truth…
  explanation     TEXT,
  hint            TEXT,
  language        TEXT NOT NULL DEFAULT 'en',
  source          TEXT,                       -- verification source where relevant (never invented)
  review_status   review_status NOT NULL DEFAULT 'verified',
  last_reviewed   DATE,
  sensitive       BOOLEAN NOT NULL DEFAULT FALSE,
  times_shown     INTEGER NOT NULL DEFAULT 0,
  times_correct   NUMERIC,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX questions_mode_idx ON questions (mode, review_status, difficulty);

CREATE TABLE accepted_answers (
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  answer      TEXT NOT NULL,
  is_canonical BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (question_id, lower(answer))
);

CREATE TABLE question_packs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  cover_color   TEXT NOT NULL DEFAULT '#244BFF',
  is_public     BOOLEAN NOT NULL DEFAULT FALSE,   -- requires moderation before TRUE
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE pack_questions (
  pack_id     UUID NOT NULL REFERENCES question_packs(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  question_id TEXT REFERENCES questions(id) ON DELETE SET NULL,
  payload     JSONB NOT NULL,
  PRIMARY KEY (pack_id, position)
);

ALTER TABLE rooms ADD CONSTRAINT rooms_pack_fk
  FOREIGN KEY (pack_id) REFERENCES question_packs(id) ON DELETE SET NULL;

-- ---------- progression ----------
CREATE TABLE achievements (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE player_achievements (
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  unlocked_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE category_stats (
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  attempts   INTEGER NOT NULL DEFAULT 0,
  correct    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, category_id)
);

-- ---------- daily ----------
CREATE TABLE daily_challenges (
  challenge_date DATE PRIMARY KEY,
  seed          BIGINT NOT NULL,
  question_ids  TEXT[] NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE daily_submissions (
  challenge_date DATE NOT NULL REFERENCES daily_challenges(challenge_date) ON DELETE CASCADE,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  guest_id    UUID REFERENCES guest_sessions(id) ON DELETE SET NULL,
  score       INTEGER NOT NULL,
  is_practice BOOLEAN NOT NULL DEFAULT FALSE,  -- repeats after the first competitive attempt
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_date, COALESCE(user_id::text, guest_id::text, gen_random_uuid()::text))
);

-- ---------- social ----------
CREATE TABLE friendships (
  user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id < friend_id)
);

CREATE TABLE private_groups (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  owner_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE group_members (
  group_id UUID NOT NULL REFERENCES private_groups(id) ON DELETE CASCADE,
  user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE leaderboards (
  scope       TEXT NOT NULL,                  -- 'global' | 'group:<uuid>' | 'friends'
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  xp          INTEGER NOT NULL DEFAULT 0,
  wins        INTEGER NOT NULL DEFAULT 0,
  games       INTEGER NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, user_id)
);

-- ---------- moderation & audit ----------
CREATE TABLE reports (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
  room_code   TEXT,
  question_id TEXT,
  prompt      TEXT,
  reason      TEXT NOT NULL,
  status      report_status NOT NULL DEFAULT 'open',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reports_status_idx ON reports (status, created_at DESC);

CREATE TABLE moderation_actions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id   UUID REFERENCES reports(id) ON DELETE SET NULL,
  target_user UUID REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,                  -- 'warn','mute','kick','ban','question-retire'
  moderator_id UUID REFERENCES users(id) ON DELETE SET NULL,
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);

-- Retention guidance (enforced by jobs, not constraints):
--   * rooms: delete 30 days after expiry (matches keep anonymised aggregates)
--   * guest_sessions: delete after expires_at
--   * audit_logs: keep >= 1 year for moderation accountability
