-- Additive tables in the existing JK Connect D1 database.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS push_message_events (
  message_id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS push_message_events_age ON push_message_events(created_at);
CREATE TABLE IF NOT EXISTS message_edits (
  message_id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 5000),
  edited_at TEXT NOT NULL
);
