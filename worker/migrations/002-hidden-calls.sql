CREATE TABLE IF NOT EXISTS hidden_calls (
  user_id TEXT NOT NULL,
  call_id TEXT NOT NULL,
  hidden_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, call_id)
);
