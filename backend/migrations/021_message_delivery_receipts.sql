ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

CREATE INDEX IF NOT EXISTS conversation_members_user_conversation_idx
  ON conversation_members (user_id, conversation_id);

CREATE INDEX IF NOT EXISTS messages_undelivered_conversation_idx
  ON messages (conversation_id)
  WHERE delivered_at IS NULL;

CREATE OR REPLACE FUNCTION notify_conversation_read()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  affected_users uuid[];
BEGIN
  IF OLD.last_read_at IS NOT DISTINCT FROM NEW.last_read_at THEN
    RETURN NEW;
  END IF;

  SELECT array_agg(user_id) INTO affected_users
  FROM conversation_members
  WHERE conversation_id = NEW.conversation_id;

  PERFORM pg_notify(
    'skillshare_changes',
    json_build_object('resource', 'messages', 'userIds', affected_users)::text
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER realtime_conversation_reads
AFTER UPDATE OF last_read_at ON conversation_members
FOR EACH ROW EXECUTE FUNCTION notify_conversation_read();
