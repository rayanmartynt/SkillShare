CREATE TABLE IF NOT EXISTS seller_payout_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  wallet_phone text NOT NULL CHECK (wallet_phone ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS digital_book_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'application/epub+zip')),
  file_size bigint NOT NULL CHECK (file_size > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS course_video_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  content_type text NOT NULL CHECK (content_type IN ('video/mp4', 'video/webm')),
  file_size bigint NOT NULL CHECK (file_size > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS marketplace_books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 180),
  author_name text NOT NULL CHECK (length(author_name) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '',
  category text NOT NULL CHECK (length(category) BETWEEN 2 AND 80),
  format text NOT NULL CHECK (format IN ('digital', 'print')),
  cover_url text,
  digital_file_id uuid REFERENCES digital_book_files(id) ON DELETE RESTRICT,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  currency_code text NOT NULL DEFAULT 'SLE' CHECK (currency_code IN ('SLE', 'USD')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((format = 'digital' AND digital_file_id IS NOT NULL) OR (format = 'print' AND digital_file_id IS NULL))
);

CREATE TABLE IF NOT EXISTS marketplace_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  product_type text NOT NULL CHECK (product_type IN ('course', 'book')),
  course_id uuid REFERENCES courses(id) ON DELETE RESTRICT,
  book_id uuid REFERENCES marketplace_books(id) ON DELETE RESTRICT,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  platform_fee_cents integer NOT NULL CHECK (platform_fee_cents >= 0),
  seller_amount_cents integer NOT NULL CHECK (seller_amount_cents > 0),
  currency_code text NOT NULL CHECK (currency_code IN ('SLE', 'USD')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled', 'failed')),
  shipping_address jsonb,
  monime_session_id text UNIQUE,
  checkout_url text,
  payout_id text UNIQUE,
  payout_status text NOT NULL DEFAULT 'not_started' CHECK (payout_status IN ('not_started', 'pending', 'processing', 'completed', 'failed')),
  payout_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  CHECK (
    (product_type = 'course' AND course_id IS NOT NULL AND book_id IS NULL)
    OR (product_type = 'book' AND book_id IS NOT NULL AND course_id IS NULL)
  ),
  CHECK (platform_fee_cents + seller_amount_cents = amount_cents)
);

CREATE INDEX IF NOT EXISTS marketplace_books_published_idx
  ON marketplace_books (created_at DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS marketplace_orders_buyer_idx
  ON marketplace_orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_orders_seller_idx
  ON marketplace_orders (seller_id, created_at DESC);
