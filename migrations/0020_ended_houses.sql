-- 90 days after a plan ends, the data of the house is deleted (src/ending.js, off by its setting). All empty while the plan runs.
ALTER TABLE billing ADD COLUMN stopped_at TEXT; -- when we heard that the plan ended. A payment empties it, and the count starts from zero
ALTER TABLE billing ADD COLUMN tried_at TEXT;   -- the last try to email the owner; one try a day
ALTER TABLE billing ADD COLUMN notice_at TEXT;  -- when that email was sent well. Empty: nothing is deleted
ALTER TABLE billing ADD COLUMN delete_on TEXT;  -- the day in that email, YYYY-MM-DD
ALTER TABLE billing ADD COLUMN told TEXT;       -- the owners (our own ids, JSON) who got that email well, so that nobody gets it again each day
ALTER TABLE billing ADD COLUMN unclear_at TEXT; -- two different states came with one number: nothing is deleted until a higher number comes
-- The sign-up number of a deleted house and nothing else about it, so that the same sign-up can't make an empty house again.
CREATE TABLE deleted_houses (request_id TEXT PRIMARY KEY, deleted_at TEXT NOT NULL);
