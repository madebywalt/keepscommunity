-- What Keeps Watch last said about a company. suspended: its houses are paused on app. (my. stays open). No row: active.
CREATE TABLE companies (
  company_id  TEXT PRIMARY KEY,
  state       TEXT NOT NULL CHECK (state IN ('active', 'suspended')),
  note        TEXT,                 -- for the owner only, written by a person at Keeps, shown as plain text
  asked_at    TEXT NOT NULL         -- when we asked; an answer to an older question changes nothing
);
