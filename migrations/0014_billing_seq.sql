ALTER TABLE billing ADD COLUMN seq INTEGER NOT NULL DEFAULT 0; -- the number of the last message that we used; it only goes up
ALTER TABLE billing ADD COLUMN pay_url TEXT;                   -- where the owner pays, on account.keepswatch.com only
