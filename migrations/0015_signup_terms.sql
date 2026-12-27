-- The Terms that the owner agreed to on the Create account page, as the sign-up message says it. Empty when it says nothing: never guessed,
-- and it locks nobody out. (users.terms_at, from 0012, is not used any more.)
ALTER TABLE billing ADD COLUMN terms_version TEXT;
ALTER TABLE billing ADD COLUMN terms_at TEXT;
