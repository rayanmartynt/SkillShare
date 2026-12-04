ALTER TABLE marketplace_orders
  ADD COLUMN monime_payment_code_id text UNIQUE,
  ADD COLUMN payment_method text
    CHECK (payment_method IS NULL OR payment_method IN ('card', 'orange_money', 'afrimoney')),
  ADD COLUMN payer_phone text,
  ADD COLUMN mobile_money_provider_id text;
