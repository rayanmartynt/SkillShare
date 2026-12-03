CREATE TABLE IF NOT EXISTS post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_comments_post_created_idx
  ON post_comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS project_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS project_comments_project_created_idx
  ON project_comments (project_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  resource_type text,
  resource_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
  ON notifications (user_id, created_at DESC) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS user_encryption_keys (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  public_key jsonb NOT NULL,
  fingerprint text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS direct_conversation_pairs (
  conversation_id uuid PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  user_low uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  CHECK (user_low < user_high),
  UNIQUE (user_low, user_high)
);

CREATE TABLE IF NOT EXISTS learning_activity (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_date date NOT NULL DEFAULT CURRENT_DATE,
  minutes integer NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  PRIMARY KEY (user_id, activity_date)
);

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS nonce text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sender_public_key jsonb;

CREATE OR REPLACE FUNCTION notify_skillshare_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  resource_name text;
  affected_user uuid;
  affected_users uuid[];
BEGIN
  resource_name := CASE TG_TABLE_NAME
    WHEN 'courses' THEN 'courses'
    WHEN 'course_modules' THEN 'courses'
    WHEN 'lessons' THEN 'courses'
    WHEN 'course_enrollments' THEN 'enrollments'
    WHEN 'lesson_progress' THEN 'enrollments'
    WHEN 'communities' THEN 'communities'
    WHEN 'community_members' THEN 'communities'
    WHEN 'posts' THEN 'posts'
    WHEN 'post_reactions' THEN 'posts'
    WHEN 'post_comments' THEN 'posts'
    WHEN 'follows' THEN 'people'
    WHEN 'profiles' THEN 'people'
    WHEN 'profile_badges' THEN 'dashboard'
    WHEN 'projects' THEN 'projects'
    WHEN 'project_comments' THEN 'projects'
    WHEN 'notifications' THEN 'notifications'
    WHEN 'messages' THEN 'messages'
    WHEN 'user_encryption_keys' THEN 'messages'
    ELSE NULL
  END;

  IF resource_name IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME IN ('course_enrollments', 'lesson_progress', 'community_members', 'notifications', 'user_encryption_keys') THEN
    IF TG_OP = 'DELETE' THEN affected_user := OLD.user_id; ELSE affected_user := NEW.user_id; END IF;
  ELSIF TG_TABLE_NAME = 'follows' THEN
    IF TG_OP = 'DELETE' THEN affected_user := OLD.follower_id; ELSE affected_user := NEW.follower_id; END IF;
  ELSIF TG_TABLE_NAME = 'profile_badges' THEN
    IF TG_OP = 'DELETE' THEN affected_user := OLD.profile_id; ELSE affected_user := NEW.profile_id; END IF;
  ELSIF TG_TABLE_NAME = 'profiles' THEN
    IF TG_OP = 'DELETE' THEN affected_user := OLD.user_id; ELSE affected_user := NEW.user_id; END IF;
  ELSIF TG_TABLE_NAME = 'projects' THEN
    IF TG_OP = 'DELETE' THEN affected_user := OLD.owner_id; ELSE affected_user := NEW.owner_id; END IF;
  ELSIF TG_TABLE_NAME IN ('post_comments', 'project_comments') THEN
    IF TG_OP = 'DELETE' THEN affected_user := OLD.author_id; ELSE affected_user := NEW.author_id; END IF;
  ELSIF TG_TABLE_NAME = 'messages' THEN
    SELECT array_agg(user_id) INTO affected_users
    FROM conversation_members WHERE conversation_id = NEW.conversation_id;
  END IF;

  PERFORM pg_notify(
    'skillshare_changes',
    json_build_object('resource', resource_name, 'userId', affected_user, 'userIds', affected_users)::text
  );
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER realtime_post_comments
AFTER INSERT OR UPDATE OR DELETE ON post_comments
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_projects
AFTER INSERT OR UPDATE OR DELETE ON projects
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_project_comments
AFTER INSERT OR UPDATE OR DELETE ON project_comments
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_notifications
AFTER INSERT OR UPDATE OR DELETE ON notifications
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_encryption_keys
AFTER INSERT OR UPDATE OR DELETE ON user_encryption_keys
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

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
  ELSIF TG_TABLE_NAME = 'post_comments' THEN
    SELECT author_id INTO recipient_id FROM posts WHERE id = NEW.post_id;
    notification_kind := 'post_comment';
    notification_title := 'New comment on your post';
    notification_body := left(NEW.content, 180);
    resource_name := 'posts';
    resource_uuid := NEW.post_id;
  ELSIF TG_TABLE_NAME = 'post_reactions' THEN
    SELECT author_id INTO recipient_id FROM posts WHERE id = NEW.post_id;
    notification_kind := 'post_reaction';
    notification_title := 'Someone liked your post';
    notification_body := '';
    resource_name := 'posts';
    resource_uuid := NEW.post_id;
  ELSIF TG_TABLE_NAME = 'project_comments' THEN
    SELECT owner_id INTO recipient_id FROM projects WHERE id = NEW.project_id;
    notification_kind := 'project_comment';
    notification_title := 'New comment on your project';
    notification_body := left(NEW.content, 180);
    resource_name := 'projects';
    resource_uuid := NEW.project_id;
  ELSE
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME IN ('post_comments', 'project_comments') THEN
    IF recipient_id IS NOT NULL AND recipient_id <> NEW.author_id THEN
      INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
      VALUES (recipient_id, NEW.author_id, notification_kind, notification_title, notification_body, resource_name, resource_uuid);
    END IF;
  ELSIF TG_TABLE_NAME = 'follows' AND recipient_id <> NEW.follower_id THEN
    SELECT full_name INTO actor_name FROM profiles WHERE user_id = NEW.follower_id;
    INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
    VALUES (recipient_id, NEW.follower_id, notification_kind, notification_title, COALESCE(actor_name, ''), resource_name, resource_uuid);
  ELSIF TG_TABLE_NAME = 'post_reactions' AND recipient_id <> NEW.user_id THEN
    SELECT full_name INTO actor_name FROM profiles WHERE user_id = NEW.user_id;
    INSERT INTO notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
    VALUES (recipient_id, NEW.user_id, notification_kind, notification_title, COALESCE(actor_name, ''), resource_name, resource_uuid);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER notify_new_follow
AFTER INSERT ON follows
FOR EACH ROW EXECUTE FUNCTION create_skillshare_activity_notification();

CREATE TRIGGER notify_post_comment
AFTER INSERT ON post_comments
FOR EACH ROW EXECUTE FUNCTION create_skillshare_activity_notification();

CREATE TRIGGER notify_post_reaction
AFTER INSERT ON post_reactions
FOR EACH ROW EXECUTE FUNCTION create_skillshare_activity_notification();

CREATE TRIGGER notify_project_comment
AFTER INSERT ON project_comments
FOR EACH ROW EXECUTE FUNCTION create_skillshare_activity_notification();
