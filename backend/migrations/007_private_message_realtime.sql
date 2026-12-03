CREATE TRIGGER realtime_messages
AFTER INSERT OR UPDATE OR DELETE ON messages
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();
