-- The name of a house in its own two addresses: <address>.keepscommunity.com and my-<address>.keepscommunity.com. Empty: only app. and my.
ALTER TABLE houses ADD COLUMN address TEXT;
CREATE UNIQUE INDEX houses_address ON houses(address) WHERE address IS NOT NULL;
-- A session belongs to one address. Empty: app. or my. itself; else the house whose own address it was made on.
ALTER TABLE sessions ADD COLUMN house_id TEXT;
-- app. hands a signed-in person over to the address of a house: one use, one minute, one browser (state), one house.
CREATE TABLE house_tickets (token_hash TEXT PRIMARY KEY, session_hash TEXT NOT NULL, house_id TEXT NOT NULL, state TEXT NOT NULL, expires_at TEXT NOT NULL);
