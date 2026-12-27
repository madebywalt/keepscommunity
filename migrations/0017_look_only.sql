-- The Keeps Watch role viewer: a look-only person on app. SQLite can't change a CHECK, so the table is made again with the same rows.
CREATE TABLE staff_new (
  house_id    TEXT NOT NULL REFERENCES houses(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  role        TEXT NOT NULL CHECK (role IN ('admin', 'member')),                     -- admin runs the house; member uses the board, tasks and bookings
  kw_role     TEXT NOT NULL CHECK (kw_role IN ('owner', 'admin', 'staff', 'viewer')), -- at the last Keeps Watch sign-in. viewer: looks, and changes nothing
  kw_company  TEXT NOT NULL,                                                         -- the row works only while the house has this same company
  kw_session  TEXT,                                                                  -- their last Keeps Watch session
  joined_at   TEXT NOT NULL,
  PRIMARY KEY (house_id, user_id),
  CHECK (kw_role <> 'viewer' OR role = 'member')                                     -- a viewer is never a house admin
);
INSERT INTO staff_new (house_id, user_id, role, kw_role, kw_company, kw_session, joined_at) SELECT house_id, user_id, role, kw_role, kw_company, kw_session, joined_at FROM staff;
DROP TABLE staff;
ALTER TABLE staff_new RENAME TO staff;
CREATE INDEX staff_user ON staff(user_id);
