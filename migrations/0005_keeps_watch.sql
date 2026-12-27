-- Staff access through Keeps Watch (off by default). Keeps Watch keeps the staff list; this app only remembers what it was told.
ALTER TABLE houses ADD COLUMN kw_company TEXT;      -- the house's Keeps Watch company id; empty = no Keeps Watch sign-in opens this house
ALTER TABLE members ADD COLUMN kw_role TEXT;        -- owner, admin or staff at the last Keeps Watch sign-in; empty = a house member who uses the emailed code
ALTER TABLE members ADD COLUMN kw_session TEXT;     -- their last Keeps Watch session, asked about before an invite they sent is accepted
ALTER TABLE sessions ADD COLUMN kw_session_id TEXT; -- set on a session that came from Keeps Watch; checked on every request
ALTER TABLE sessions ADD COLUMN kw_companies TEXT;  -- JSON list of the company ids this session may open
