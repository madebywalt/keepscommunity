-- House news. A story with at most one photo. name: the name that the writer wants to show. public_ok: the writer said yes to the public page.
CREATE TABLE stories (
  id         TEXT PRIMARY KEY,
  house_id   TEXT NOT NULL REFERENCES houses(id),
  author_id  TEXT NOT NULL REFERENCES users(id),
  headline   TEXT NOT NULL,
  body       TEXT NOT NULL,
  name       TEXT NOT NULL,
  public_ok  INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX stories_house ON stories(house_id, created_at);
-- One photo for each story: a JPG without place or camera data, base64. v changes with each new photo and is in its address.
CREATE TABLE story_photos (story_id TEXT PRIMARY KEY REFERENCES stories(id), house_id TEXT NOT NULL REFERENCES houses(id), data TEXT NOT NULL, v TEXT NOT NULL);
-- The public page is on when there is a row. Turned off, the row and its link are gone; turned on again, it is a new link.
CREATE TABLE news_pages (house_id TEXT PRIMARY KEY REFERENCES houses(id), token TEXT NOT NULL UNIQUE, on_at TEXT NOT NULL);
