-- Member tags say who a person is to the house (apart from the admin role). Tags change no access in V1.
-- One row per tag, so new tags (Guest, Owner) can be added later without a rebuild; the server keeps the list of allowed tags.
CREATE TABLE member_tags (
  house_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  tag         TEXT NOT NULL,
  until       TEXT,                            -- end date (YYYY-MM-DD), subletter only
  PRIMARY KEY (house_id, user_id, tag)
);
ALTER TABLE invites ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';   -- JSON [{tag, until}], applied when the invite is accepted
