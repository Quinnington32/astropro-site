-- Whether the team has posted this listing on our own two Facebook pages.
ALTER TABLE sublease_boost ADD COLUMN pages INTEGER NOT NULL DEFAULT 0;
