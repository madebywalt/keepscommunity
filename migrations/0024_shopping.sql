-- The shopping list. No prices. An item stays with the names of who asked and who bought it. name_key: small letters, so that one thing is on the
-- list only once, also when two people tap at one moment.
CREATE TABLE shopping (
  id         TEXT PRIMARY KEY,
  house_id   TEXT NOT NULL REFERENCES houses(id),
  name       TEXT NOT NULL,
  name_key   TEXT NOT NULL,
  asked_by   TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  bought_by  TEXT REFERENCES users(id),
  bought_at  TEXT
);
CREATE UNIQUE INDEX shopping_once ON shopping(house_id, name_key) WHERE bought_at IS NULL;
CREATE INDEX shopping_house ON shopping(house_id, bought_at);
-- What the house always buys. One tap puts it on the list.
CREATE TABLE basics (
  id         TEXT PRIMARY KEY,
  house_id   TEXT NOT NULL REFERENCES houses(id),
  name       TEXT NOT NULL,
  name_key   TEXT NOT NULL,
  added_by   TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (house_id, name_key)
);
