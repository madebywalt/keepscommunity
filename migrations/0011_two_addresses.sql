-- Two addresses: app. for the house's owner, admins and staff (Keeps Watch), my. for residents and investors (emailed code).
-- One person can have both places in one house, so staff get their own table. A resident has no admin role any more.
CREATE TABLE staff (
  house_id    TEXT NOT NULL REFERENCES houses(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  role        TEXT NOT NULL CHECK (role IN ('admin', 'member')),           -- admin runs the house; member uses the board, tasks and bookings
  kw_role     TEXT NOT NULL CHECK (kw_role IN ('owner', 'admin', 'staff')), -- at the last Keeps Watch sign-in
  kw_company  TEXT NOT NULL,                                               -- the row works only while the house has this same company
  kw_session  TEXT,                                                        -- their last Keeps Watch session
  joined_at   TEXT NOT NULL,
  PRIMARY KEY (house_id, user_id)
);
CREATE INDEX staff_user ON staff(user_id);
INSERT INTO staff (house_id, user_id, role, kw_role, kw_company, kw_session, joined_at)
  SELECT house_id, user_id, role, kw_role, kw_company, kw_session, joined_at FROM members WHERE kw_role IS NOT NULL AND kw_company IS NOT NULL;
DELETE FROM members WHERE kw_role IS NOT NULL;
UPDATE members SET role = 'member';
UPDATE invites SET role = 'member';
ALTER TABLE members DROP COLUMN kw_role;
ALTER TABLE members DROP COLUMN kw_session;
ALTER TABLE members DROP COLUMN kw_company;
-- Every session belongs to one address. The old ones have none, so they end.
DELETE FROM sessions;
ALTER TABLE sessions ADD COLUMN side TEXT CHECK (side IN ('app', 'my'));
-- A house starts only with Keeps Watch, so the list of emails that could start one ends.
DELETE FROM settings WHERE k = 'house_creators';
