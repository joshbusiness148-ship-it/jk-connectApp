-- A view receipt belongs to the active update and its authenticated viewer.
CREATE TABLE IF NOT EXISTS story_views (
  story_id TEXT NOT NULL,
  poster_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  viewed_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(story_id, viewer_id),
  CHECK(poster_id <> viewer_id)
);
CREATE INDEX IF NOT EXISTS story_views_poster ON story_views(poster_id, story_id);
CREATE INDEX IF NOT EXISTS story_views_expiry ON story_views(expires_at);
