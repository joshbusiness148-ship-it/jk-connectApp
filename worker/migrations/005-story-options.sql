-- Per-user My Day sharing controls and abuse reports.
CREATE TABLE IF NOT EXISTS story_options (
  story_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  allow_reshare INTEGER NOT NULL DEFAULT 0 CHECK (allow_reshare IN (0,1)),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS story_options_owner ON story_options(owner_id);
CREATE TABLE IF NOT EXISTS story_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  poster_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(story_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS story_reports_age ON story_reports(created_at);
