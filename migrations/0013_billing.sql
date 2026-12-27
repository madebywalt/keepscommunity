-- What the shared sign-up service told us about a house that started there. No card data, no email address. No row: a house without a bill.
CREATE TABLE billing (
  house_id    TEXT PRIMARY KEY REFERENCES houses(id),
  request_id  TEXT NOT NULL UNIQUE,              -- the sign-up that made the house; the same one again gives the same house
  plan        TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('active', 'failed', 'cancelled', 'stopped')),
  paid_until  TEXT,                              -- cancelled: the house stays open until then
  told_at     TEXT NOT NULL                      -- the time in the last message that we used; an older message changes nothing
);
