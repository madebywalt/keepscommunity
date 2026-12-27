-- When an admin cancels someone else's booking, the reason reaches that person here (shown on their Home until dismissed).
CREATE TABLE notes (
  id          TEXT PRIMARY KEY,
  house_id    TEXT NOT NULL REFERENCES houses(id),
  user_id     TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  seen_at     TEXT
);
CREATE INDEX notes_user ON notes(user_id, house_id, seen_at);
