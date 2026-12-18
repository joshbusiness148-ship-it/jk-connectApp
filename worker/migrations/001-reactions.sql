CREATE TABLE IF NOT EXISTS reactions (
  kind TEXT NOT NULL CHECK(kind IN ('message','story')),
  target_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER,
  PRIMARY KEY(kind,target_id,user_id),
  CHECK((kind='message' AND expires_at IS NULL) OR (kind='story' AND expires_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS reactions_expiry ON reactions(expires_at) WHERE expires_at IS NOT NULL;
