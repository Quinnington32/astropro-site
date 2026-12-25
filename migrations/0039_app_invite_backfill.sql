-- Existing paid listings already know about the app; only new payments (and Raegan, i71kkhzs4c09) get the automatic app-access email.
INSERT OR IGNORE INTO sublease_events (day,name,n) SELECT 'appinvite', id, 1 FROM sublease_listings WHERE paid_at IS NOT NULL AND id <> 'i71kkhzs4c09';
