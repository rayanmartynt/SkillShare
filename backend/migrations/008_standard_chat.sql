ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS content text;

UPDATE messages
SET content = 'This older message was sent in the previous chat format and cannot be displayed.'
WHERE content IS NULL;

ALTER TABLE messages
  ALTER COLUMN content SET DEFAULT '',
  ALTER COLUMN content SET NOT NULL,
  ALTER COLUMN ciphertext SET DEFAULT '',
  ALTER COLUMN ciphertext_algorithm SET DEFAULT 'PLAINTEXT';
