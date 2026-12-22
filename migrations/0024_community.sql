-- LeaseEscape community: students share what's working, the team jumps in.
CREATE TABLE IF NOT EXISTS app_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  author TEXT NOT NULL,
  school TEXT,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  team INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  like_count INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_posts_feed ON app_posts (hidden, pinned, created_at);
CREATE TABLE IF NOT EXISTS app_post_replies (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  author TEXT NOT NULL,
  school TEXT,
  body TEXT NOT NULL,
  team INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_replies_post ON app_post_replies (post_id, created_at);
CREATE TABLE IF NOT EXISTS app_post_likes (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
INSERT OR IGNORE INTO app_posts (id,user_id,author,school,kind,body,team,pinned,created_at) VALUES
 ('welcome-1','team','LeaseEscape Team',NULL,'tip','Welcome to the Sublease Experience Center. This is where students who are leaving early swap what is working and what is not. Post a win, ask a question, or tell us what is stuck. The team checks in every day.',1,1,'2026-12-22T00:00:00.000Z'),
 ('tip-1','team','LeaseEscape Team',NULL,'tip','Fastest way to get replies: add a move-in incentive. A free first month or covering the signing fee gets listings picked first. Tell us what you are offering.',1,0,'2026-12-22T00:01:00.000Z'),
 ('tip-2','team','LeaseEscape Team',NULL,'working','What is working right now: 4 bright daytime photos, a clear move-in date in the first line, and answering messages within an hour.',1,0,'2026-12-22T00:02:00.000Z');
