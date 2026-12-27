-- Room offers and booking links. An offer is a row in away with room_free: the nights from first_day up to last_day, on which the guest leaves.
-- ask_first 1: no link before the housemate says yes (also for each room that was marked free before this part). guest_note: for the guest; note: for the house.
ALTER TABLE away ADD COLUMN ask_first INTEGER NOT NULL DEFAULT 1;
ALTER TABLE away ADD COLUMN guest_note TEXT NOT NULL DEFAULT '';
ALTER TABLE notes ADD COLUMN title TEXT NOT NULL DEFAULT 'Booking cancelled';
-- One invitation: one room, one stay, one friend. user_id: a housemate's room, with the offer in away_id; or bookable_id: the guest room.
CREATE TABLE stays (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL REFERENCES houses(id),
  user_id     TEXT,
  away_id     TEXT,
  bookable_id TEXT,
  friend      TEXT NOT NULL,                 -- the name that the manager typed
  first_night TEXT NOT NULL,                 -- YYYY-MM-DD
  leaves_on   TEXT NOT NULL,
  made_by     TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  state       TEXT NOT NULL CHECK (state IN ('asked', 'open', 'booked', 'declined', 'stopped', 'cancelled')),
  ends_at     TEXT NOT NULL,                 -- when the link or the question ends; after a stop or a cancel, that moment
  token       TEXT UNIQUE,                   -- the secret part of the link, only while it is open
  guest_name  TEXT,                          -- both only after the email was confirmed
  guest_email TEXT,
  booked_at   TEXT,
  code_id     TEXT,                          -- the code that made the booking: the mark of its one step
  CHECK ((user_id IS NULL) <> (bookable_id IS NULL))
);
CREATE INDEX stays_house ON stays(house_id, leaves_on);
-- One row for each night in a housemate's room. The key refuses a second booking of the same night. The guest room has booking_units for this.
CREATE TABLE stay_nights (house_id TEXT NOT NULL, user_id TEXT NOT NULL, night TEXT NOT NULL, stay_id TEXT NOT NULL REFERENCES stays(id), PRIMARY KEY (house_id, user_id, night));
ALTER TABLE bookings ADD COLUMN stay_id TEXT; -- a guest's stay in the guest room
-- Codes for a guest's email. Apart from the sign-in codes, so that such a code can never sign anyone in.
CREATE TABLE stay_codes (
  id         TEXT PRIMARY KEY,
  house_id   TEXT NOT NULL,
  stay_id    TEXT NOT NULL REFERENCES stays(id),
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  code_hash  TEXT NOT NULL,
  bind_hash  TEXT NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
