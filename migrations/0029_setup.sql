-- The guide "Welcome to Keeps Community" for a new house. setup: a short list of words, about the house and not about a person:
-- rooms, invite, book: that step was skipped. hide: not on Home now. end: all three steps are done or skipped; the guide never comes back.
ALTER TABLE house_settings ADD COLUMN setup TEXT NOT NULL DEFAULT '';
-- A house that has members already does not see it.
INSERT INTO house_settings (house_id, setup, updated_at) SELECT id, 'end', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM houses h WHERE EXISTS (SELECT 1 FROM members m WHERE m.house_id = h.id) ON CONFLICT (house_id) DO UPDATE SET setup = 'end';
