-- One sign-in page (src/onein.js). A row is one try to sign in, from the email to the choice of the place. It lives 10 minutes, and 10 more after the
-- right code; the hourly run deletes it. The typed email, who sent the code, and the link of Keeps Watch are only in box, which is locked with a key that
-- only the browser has (bind). So this table shows nobody's address and nobody's kind of account, also not to us.
CREATE TABLE tickets (
  id         TEXT PRIMARY KEY,
  bind_hash  TEXT NOT NULL,
  box        TEXT NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  may        TEXT NOT NULL DEFAULT '',     -- after the right code: app, my, or app,my
  pass_hash  TEXT,                         -- the one-use pass to my., 60 seconds, with the address locked by that pass
  pass_box   TEXT,
  pass_until TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX tickets_pass ON tickets(pass_hash);
-- The counters held typed addresses as they were typed. From now on a counter holds a keyed hash (mask in src/util.js).
DELETE FROM limits WHERE instr(k, '@') > 0;
