CREATE TABLE IF NOT EXISTS marketplace_order_hidden_for (
  order_id uuid NOT NULL REFERENCES marketplace_orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, user_id)
);

CREATE INDEX IF NOT EXISTS marketplace_order_hidden_for_user_idx
  ON marketplace_order_hidden_for (user_id, hidden_at DESC);
