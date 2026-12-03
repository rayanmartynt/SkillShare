CREATE OR REPLACE FUNCTION create_skillshare_activity_notification()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  recipient_id uuid;
  actor_name text;
  notification_kind text;
  notification_title text;
  notification_body text;
  resource_name text;
  resource_uuid uuid;
BEGIN
  IF TG_TABLE_NAME = 'follows' THEN
    recipient_id := NEW.following_id;
    notification_kind := 'follow';
    notification_title := 'New follower';
    notification_body := 'Someone started following you.';
    resource_name := 'people';
    resource_uuid := NEW.follower_id;
    IF recipient_id <> NEW.follower_id THEN
      SELECT full_name INTO actor_name FROM profiles WHERE user_id = NEW.follower_id;
      INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
      VALUES (recipient_id, NEW.follower_id, notification_kind, notification_title, COALESCE(actor_name, ''), resource_name, resource_uuid);
    END IF;
  ELSIF TG_TABLE_NAME = 'post_comments' THEN
    SELECT author_id INTO recipient_id FROM posts WHERE id = NEW.post_id;
    IF recipient_id IS NOT NULL AND recipient_id <> NEW.author_id THEN
      INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
      VALUES (recipient_id, NEW.author_id, 'post_comment', 'New comment on your post',
        left(NEW.content, 180), 'posts', NEW.post_id);
    END IF;
  ELSIF TG_TABLE_NAME = 'post_reactions' THEN
    SELECT author_id INTO recipient_id FROM posts WHERE id = NEW.post_id;
    IF recipient_id IS NOT NULL AND recipient_id <> NEW.user_id THEN
      SELECT full_name INTO actor_name FROM profiles WHERE user_id = NEW.user_id;
      INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
      VALUES (recipient_id, NEW.user_id, 'post_reaction', 'Someone liked your post',
        COALESCE(actor_name, ''), 'posts', NEW.post_id);
    END IF;
  ELSIF TG_TABLE_NAME = 'project_comments' THEN
    SELECT owner_id INTO recipient_id FROM projects WHERE id = NEW.project_id;
    IF recipient_id IS NOT NULL AND recipient_id <> NEW.author_id THEN
      INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
      VALUES (recipient_id, NEW.author_id, 'project_comment', 'New comment on your project',
        left(NEW.content, 180), 'projects', NEW.project_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
