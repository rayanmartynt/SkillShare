ALTER TABLE communities
  ADD COLUMN IF NOT EXISTS posts_require_approval boolean NOT NULL DEFAULT false;
