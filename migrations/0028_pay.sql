-- How a housemate, or the house for its guest room, is paid by a guest, directly. The app moves no money. owner: a user id, or 'house'.
-- set_by: for 'house' the owner who set it; it counts only while that person is an owner.
-- name: the name, phone or email that the person uses in that app; never a card or a bank account number (src/pay.js refuses it).
CREATE TABLE pay_ways (house_id TEXT NOT NULL, owner TEXT NOT NULL, app TEXT NOT NULL CHECK (app IN ('venmo', 'zelle', 'cashapp', 'paypal', 'other')), name TEXT NOT NULL, set_by TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (house_id, owner));
-- A change waits here for the emailed code. app empty: remove it.
CREATE TABLE pay_codes (id TEXT PRIMARY KEY, house_id TEXT NOT NULL, user_id TEXT NOT NULL, owner TEXT NOT NULL, app TEXT, name TEXT, code_hash TEXT NOT NULL, bind_hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL, used_at TEXT);
-- Prices for a night, in cents. Empty: free. A link keeps the price that it was made with.
ALTER TABLE away ADD COLUMN price INTEGER;
ALTER TABLE bookables ADD COLUMN price INTEGER;
ALTER TABLE stays ADD COLUMN price INTEGER;
ALTER TABLE stays ADD COLUMN paid_at TEXT;
ALTER TABLE stays ADD COLUMN guest_key TEXT; -- the hash of the secret part of the guest's own page, which only the guest gets, after the booking counts
CREATE UNIQUE INDEX stays_guest ON stays(guest_key);
