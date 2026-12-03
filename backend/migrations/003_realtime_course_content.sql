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
    WHEN 'course_modules' THEN 'courses'
    WHEN 'lessons' THEN 'courses'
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

CREATE TRIGGER realtime_course_modules
AFTER INSERT OR UPDATE OR DELETE ON course_modules
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();

CREATE TRIGGER realtime_lessons
AFTER INSERT OR UPDATE OR DELETE ON lessons
FOR EACH ROW EXECUTE FUNCTION notify_skillshare_change();
