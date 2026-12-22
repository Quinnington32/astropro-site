-- Weekly progress email: remembers when each listing last got one.
CREATE TABLE IF NOT EXISTS sublease_weekly (
  listing_id TEXT PRIMARY KEY,
  last_sent TEXT NOT NULL
);
