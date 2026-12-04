CREATE TABLE IF NOT EXISTS user_kyc_documents (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('passport', 'drivers_license', 'national_id')),
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'application/pdf')),
  file_size bigint NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason text,
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_kyc_documents_review_idx
  ON user_kyc_documents (created_at DESC) WHERE status = 'pending';

ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_status_check;
ALTER TABLE courses
  ADD CONSTRAINT courses_status_check
  CHECK (status IN ('draft', 'pending_review', 'published', 'rejected', 'archived'));
ALTER TABLE courses ADD COLUMN IF NOT EXISTS review_feedback text;

ALTER TABLE marketplace_books DROP CONSTRAINT IF EXISTS marketplace_books_status_check;
ALTER TABLE marketplace_books
  ADD CONSTRAINT marketplace_books_status_check
  CHECK (status IN ('draft', 'pending_review', 'published', 'rejected', 'archived'));
ALTER TABLE marketplace_books ADD COLUMN IF NOT EXISTS review_feedback text;

CREATE INDEX IF NOT EXISTS courses_pending_review_idx
  ON courses (created_at DESC) WHERE status = 'pending_review';
CREATE INDEX IF NOT EXISTS marketplace_books_pending_review_idx
  ON marketplace_books (created_at DESC) WHERE status = 'pending_review';
