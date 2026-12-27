-- Keeps Community V1. One database; every row that belongs to a house carries house_id, and the server checks membership on every read and write.
CREATE TABLE users (
  id          TEXT PRIMARY KEY,                -- our own id; a sign-in provider never becomes the key
  email       TEXT NOT NULL UNIQUE,            -- lower case, confirmed by an emailed code
  name        TEXT NOT NULL DEFAULT '',
  kw_account  TEXT,                            -- Keeps Watch account number, empty until linked (matched by confirmed email the first time)
  created_at  TEXT NOT NULL
);
-- Each way in: provider + subject. Today only 'email'; Keeps Watch adds rows here later and nothing else changes.
CREATE TABLE identities (
  provider    TEXT NOT NULL,
  subject     TEXT NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_user ON identities(user_id);
-- Emailed codes: hash only, tied to the browser that asked (bind), 10 minutes, one use, 5 tries.
CREATE TABLE codes (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  bind_hash   TEXT NOT NULL,
  tries       INTEGER NOT NULL DEFAULT 0,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX codes_email ON codes(email);
CREATE TABLE limits (k TEXT NOT NULL, hour TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (k, hour));
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  last_seen   TEXT
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE houses (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  sample      INTEGER NOT NULL DEFAULT 0,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE TABLE rooms (id TEXT PRIMARY KEY, house_id TEXT NOT NULL REFERENCES houses(id), name TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX rooms_house ON rooms(house_id);
CREATE TABLE members (
  house_id    TEXT NOT NULL REFERENCES houses(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  role        TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  joined_at   TEXT NOT NULL,
  PRIMARY KEY (house_id, user_id)
);
CREATE INDEX members_user ON members(user_id);
CREATE TABLE invites (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL REFERENCES houses(id),
  email       TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at  TEXT
);
CREATE INDEX invites_email ON invites(email);
CREATE TABLE posts (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL REFERENCES houses(id),
  author_id   TEXT NOT NULL,
  body        TEXT NOT NULL,
  pinned      INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  last_at     TEXT NOT NULL,                   -- newest activity (post or reply), for unread marks
  deleted_at  TEXT
);
CREATE INDEX posts_house ON posts(house_id, last_at);
CREATE TABLE replies (
  id          TEXT PRIMARY KEY,
  post_id     TEXT NOT NULL REFERENCES posts(id),
  house_id    TEXT NOT NULL,
  author_id   TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  deleted_at  TEXT
);
CREATE INDEX replies_post ON replies(post_id, created_at);
CREATE TABLE reads (user_id TEXT NOT NULL, post_id TEXT NOT NULL, read_at TEXT NOT NULL, PRIMARY KEY (user_id, post_id));
CREATE TABLE tasks (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL REFERENCES houses(id),
  title       TEXT NOT NULL,
  owner_id    TEXT,
  due         TEXT,                            -- YYYY-MM-DD or NULL
  safety      INTEGER NOT NULL DEFAULT 0,
  done_at     TEXT,
  done_by     TEXT,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  deleted_at  TEXT
);
CREATE INDEX tasks_house ON tasks(house_id, done_at);
CREATE TABLE bookables (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL REFERENCES houses(id),
  name        TEXT NOT NULL,
  mode        TEXT NOT NULL CHECK (mode IN ('slot', 'night')),
  slot_minutes INTEGER NOT NULL DEFAULT 60,    -- slot mode: 30, 60, 90 or 120
  created_at  TEXT NOT NULL,
  removed_at  TEXT
);
CREATE INDEX bookables_house ON bookables(house_id);
CREATE TABLE bookings (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL,
  bookable_id TEXT NOT NULL REFERENCES bookables(id),
  user_id     TEXT NOT NULL,
  start_at    TEXT NOT NULL,                   -- slot: YYYY-MM-DDTHH:MM (house local); night: YYYY-MM-DD
  end_at      TEXT NOT NULL,                   -- exclusive
  note        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL
);
CREATE INDEX bookings_house ON bookings(house_id, start_at);
-- Double booking is blocked by the database: every slot or night a booking covers is one row, and the primary key refuses a second.
CREATE TABLE booking_units (
  bookable_id TEXT NOT NULL,
  unit        TEXT NOT NULL,
  booking_id  TEXT NOT NULL REFERENCES bookings(id),
  PRIMARY KEY (bookable_id, unit)
);
CREATE INDEX booking_units_booking ON booking_units(booking_id);
