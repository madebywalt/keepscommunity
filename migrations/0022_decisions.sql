-- A proposal that the house votes on. The rule is a copy of the house's rule on that day, so a later change of the setting changes no open vote.
-- The result is not stored: it follows from the votes, which nobody can change after closes_at.
CREATE TABLE decisions (
  id           TEXT PRIMARY KEY,
  house_id     TEXT NOT NULL REFERENCES houses(id),
  author_id    TEXT NOT NULL REFERENCES users(id),
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  rule         TEXT NOT NULL CHECK (rule IN ('more_yes', 'no_no', 'unless')),
  closes_at    TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  withdrawn_at TEXT,
  edits        INTEGER NOT NULL DEFAULT 0 -- a vote names the version of the text that the person saw
);
CREATE INDEX decisions_house ON decisions(house_id, closes_at);
-- One vote for each person; never secret. It stays when the person leaves.
CREATE TABLE votes (
  decision_id TEXT NOT NULL REFERENCES decisions(id),
  house_id    TEXT NOT NULL REFERENCES houses(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  choice      TEXT NOT NULL CHECK (choice IN ('yes', 'no', 'none')),
  voted_at    TEXT NOT NULL,
  PRIMARY KEY (decision_id, user_id)
);
ALTER TABLE house_settings ADD COLUMN vote_rule TEXT NOT NULL DEFAULT 'more_yes';
