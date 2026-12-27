-- Settings of a house. phone and address: only for the people who run the house, and for residents when the owner turns contact_shown on.
-- Never for investors and never on a public page.
CREATE TABLE house_settings (
  house_id       TEXT PRIMARY KEY REFERENCES houses(id),
  phone          TEXT NOT NULL DEFAULT '',
  email          TEXT NOT NULL DEFAULT '',             -- the house's public email address
  address        TEXT NOT NULL DEFAULT '',
  contact_shown  INTEGER NOT NULL DEFAULT 0,
  time_zone      TEXT NOT NULL DEFAULT '',             -- empty: each person's own device
  rules          TEXT NOT NULL DEFAULT '',
  updated_at     TEXT NOT NULL
);
CREATE TABLE house_logos (house_id TEXT PRIMARY KEY REFERENCES houses(id), type TEXT NOT NULL CHECK (type IN ('image/png', 'image/jpeg')), data TEXT NOT NULL, v TEXT NOT NULL); -- data: base64, 200 KB at most
