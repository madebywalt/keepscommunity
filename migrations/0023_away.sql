-- Who's home. Days away and "My room is free", marked by the resident. first_day and last_day are both away. Deleted 30 days after last_day
-- (the hourly run), and when the person leaves the house.
CREATE TABLE away (
  id         TEXT PRIMARY KEY,
  house_id   TEXT NOT NULL REFERENCES houses(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  first_day  TEXT NOT NULL,
  last_day   TEXT NOT NULL,
  room_free  INTEGER NOT NULL DEFAULT 0,
  note       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX away_house ON away(house_id, last_day);
