ALTER TABLE messages
  ADD COLUMN message_kind text NOT NULL DEFAULT 'text'
    CHECK (message_kind IN ('text', 'missed_call')),
  ADD COLUMN call_media_type text
    CHECK (call_media_type IS NULL OR call_media_type IN ('audio', 'video')),
  ADD COLUMN call_id uuid;

ALTER TABLE messages
  ADD CONSTRAINT messages_call_record_fields_check CHECK (
    (message_kind = 'text' AND call_media_type IS NULL AND call_id IS NULL)
    OR (message_kind = 'missed_call' AND call_media_type IS NOT NULL AND call_id IS NOT NULL)
  );

CREATE UNIQUE INDEX messages_call_id_unique_idx
  ON messages (call_id)
  WHERE call_id IS NOT NULL;
