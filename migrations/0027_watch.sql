-- "Tell me when a place goes up in my city" signups.
CREATE TABLE IF NOT EXISTS sublease_watch (
  email TEXT NOT NULL,
  market TEXT NOT NULL,
  market_name TEXT,
  created_at TEXT NOT NULL,
  notified_at TEXT,
  PRIMARY KEY (email, market)
);
