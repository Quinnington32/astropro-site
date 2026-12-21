-- Free tier: a listing is 'free' (live on the site for 30 days, no War Room) until the owner upgrades and pays.
ALTER TABLE sublease_listings ADD COLUMN tier TEXT NOT NULL DEFAULT 'paid';
