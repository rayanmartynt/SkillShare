CREATE OR REPLACE FUNCTION notify_skillshare_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  resource_name text;
  affected_user uuid;
BEGIN
  resource_name := CASE TG_TABLE_NAME
    WHEN 'courses' THEN 'courses'
    WHEN 'course_enrollments' THEN 'enrollments'
    WHEN 'lesson_progress' THEN 'enrollments'
    WHEN 'communities' THEN 'communities'
    WHEN 'community_members' THEN 'communities'
    WHEN 'posts' THEN 'posts'
    WHEN 'post_reactions' THEN 'posts'
    WHEN 'follows' THEN 'people'
    WHEN 'profiles' THEN 'people'
    WHEN 'profile_badges' THEN 'dashboard'
    ELSE NULL
  END;

  IF resource_name IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME IN ('course_enrollments', 'lesson_progress', 'community_members') THEN
    IF TG_OP = 'DELETE' THEN
      affected_user := OLD.user_id;
    ELSE
      affected_user := NEW.user_id;
    END IF;
  ELSIF TG_TABLE_NAME = 'follows' THEN
    IF TG_OP = 'DELETE' THEN
      affected_user := OLD.follower_id;
    ELSE
      affected_user := NEW.follower_id;
    END IF;
  ELSIF TG_TABLE_NAME = 'profile_badges' THEN
    IF TG_OP = 'DELETE' THEN
      affected_user := OLD.profile_id;
    ELSE
      affected_user := NEW.profile_id;
    END IF;
  ELSIF TG_TABLE_NAME = 'profiles' THEN
    IF TG_OP = 'DELETE' THEN
      affected_user := OLD.user_id;
    ELSE
      affected_user := NEW.user_id;
    END IF;
  END IF;

  PERFORM pg_notify(
    'skillshare_changes',
    json_build_object('resource', resource_name, 'userId', affected_user)::text
  );
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER realtime_courses
AFTER INSERT OR UPDATE OR DELETE ON courses
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_course_enrollments
AFTER INSERT OR UPDATE OR DELETE ON course_enrollments
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_lesson_progress
AFTER INSERT OR UPDATE OR DELETE ON lesson_progress
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_communities
AFTER INSERT OR UPDATE OR DELETE ON communities
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_community_members
AFTER INSERT OR UPDATE OR DELETE ON community_members
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_posts
AFTER INSERT OR UPDATE OR DELETE ON posts
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_post_reactions
AFTER INSERT OR UPDATE OR DELETE ON post_reactions
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_follows
AFTER INSERT OR UPDATE OR DELETE ON follows
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_profiles
AFTER INSERT OR UPDATE OR DELETE ON profiles
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_profile_badges
AFTER INSERT OR UPDATE OR DELETE ON profile_badges
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();
