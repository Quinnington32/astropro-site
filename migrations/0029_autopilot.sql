-- Auto-Pilot: owner opts in to automatic rent steps when a listing gets no messages.
CREATE TABLE IF NOT EXISTS sublease_autopilot (
  listing_id TEXT PRIMARY KEY,
  step INTEGER NOT NULL,
  floor INTEGER NOT NULL,
  last_change TEXT NOT NULL,
  drops INTEGER NOT NULL DEFAULT 0
);
