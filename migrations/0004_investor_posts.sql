-- Investor access: a person with only the Investor tag sees only the posts shared with investors.
-- Off for every post until its writer turns it on. (The Owner tag needs no change here: the server keeps the list of tags.)
ALTER TABLE posts ADD COLUMN investors INTEGER NOT NULL DEFAULT 0;
