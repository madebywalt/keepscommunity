-- For a house that runs this app itself, without Keeps Watch (src/ownstaff.js): the people whom an owner or admin added to the team.
-- The owners are not here: they are in the setting OWNER_EMAILS. On an app with Keeps Watch this table stays empty.
CREATE TABLE own_staff (
  email    TEXT PRIMARY KEY,                                          -- lower case
  role     TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'viewer')),
  added_by TEXT NOT NULL,
  added_at TEXT NOT NULL
);
