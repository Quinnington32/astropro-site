-- Posts that live somewhere else (Facebook, Zillow...), added with the poster's OK. No contact details are stored.
CREATE TABLE IF NOT EXISTS market_posts (
  id TEXT PRIMARY KEY, market TEXT NOT NULL, title TEXT NOT NULL, rent INTEGER, bedrooms INTEGER, area TEXT, dates TEXT, summary TEXT, photo TEXT,
  source TEXT NOT NULL, source_url TEXT NOT NULL UNIQUE, consent_by TEXT NOT NULL, consent_how TEXT NOT NULL,
  status TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS market_posts_market ON market_posts (market, status);
