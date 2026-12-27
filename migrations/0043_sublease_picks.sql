-- Which partner sites a student asked us to send their listing to, and when they approved it.
CREATE TABLE IF NOT EXISTS sublease_picks (listing_id TEXT PRIMARY KEY, sites TEXT NOT NULL, consent_at TEXT NOT NULL, updated_at TEXT NOT NULL);
