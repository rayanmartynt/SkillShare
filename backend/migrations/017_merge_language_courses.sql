DO $$
DECLARE
  course_merge record;
  target_course_id uuid;
  source_course_id uuid;
  first_new_module_order integer;
BEGIN
  FOR course_merge IN
    SELECT * FROM (VALUES
      ('python-foundations-beginners', 'python-fastapi-backend-beginners'),
      ('java-foundations-beginners', 'spring-boot-backend-beginners'),
      ('javascript-foundations-beginners', 'javascript-tooling-packages'),
      ('javascript-foundations-beginners', 'nodejs-backend-beginners'),
      ('javascript-foundations-beginners', 'fullstack-javascript-capstone')
    ) AS merges(target_slug, source_slug)
  LOOP
    SELECT id INTO target_course_id
    FROM courses
    WHERE slug = course_merge.target_slug;
    SELECT id INTO source_course_id
    FROM courses
    WHERE slug = course_merge.source_slug;

    IF target_course_id IS NULL OR source_course_id IS NULL THEN
      RAISE EXCEPTION 'Cannot consolidate missing course pair: %, %',
        course_merge.target_slug, course_merge.source_slug;
    END IF;

    INSERT INTO course_enrollments (
      course_id, user_id, progress_percent, last_lesson_id, completed_at, created_at
    )
    SELECT target_course_id, enrollment.user_id, enrollment.progress_percent,
           enrollment.last_lesson_id, enrollment.completed_at, enrollment.created_at
    FROM course_enrollments enrollment
    WHERE enrollment.course_id = source_course_id
    ON CONFLICT (course_id, user_id) DO UPDATE
    SET progress_percent = GREATEST(course_enrollments.progress_percent, EXCLUDED.progress_percent),
        last_lesson_id = CASE
          WHEN EXCLUDED.progress_percent > course_enrollments.progress_percent
            THEN EXCLUDED.last_lesson_id
          ELSE COALESCE(course_enrollments.last_lesson_id, EXCLUDED.last_lesson_id)
        END,
        completed_at = COALESCE(course_enrollments.completed_at, EXCLUDED.completed_at),
        created_at = LEAST(course_enrollments.created_at, EXCLUDED.created_at);

    DELETE FROM course_enrollments
    WHERE course_id = source_course_id;

    SELECT COALESCE(MAX(sort_order), 0) + 1
      INTO first_new_module_order
    FROM course_modules
    WHERE course_id = target_course_id;

    UPDATE course_modules module
    SET course_id = target_course_id,
        sort_order = first_new_module_order + moved.module_order - 1
    FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY sort_order, id) AS module_order
      FROM course_modules
      WHERE course_id = source_course_id
    ) moved
    WHERE module.id = moved.id;

    DELETE FROM course_roadmap_courses
    WHERE course_id = source_course_id;

    UPDATE courses target
    SET estimated_minutes = target.estimated_minutes + source.estimated_minutes
    FROM courses source
    WHERE target.id = target_course_id
      AND source.id = source_course_id;

    UPDATE courses
    SET status = 'archived'
    WHERE id = source_course_id;
  END LOOP;
END $$;

UPDATE courses
SET title = 'Python: Complete Programming and API Development',
    description = 'One complete Python course: syntax, types, decisions, loops, functions, collections, files, modules, exceptions, classes, and production-ready web APIs with FastAPI.'
WHERE slug = 'python-foundations-beginners';

UPDATE courses
SET title = 'Java: Complete Programming and Backend Development',
    description = 'One complete Java course: syntax, types, control flow, methods, arrays, object-oriented design, exceptions, collections, and production-ready REST APIs with Spring Boot.'
WHERE slug = 'java-foundations-beginners';

UPDATE courses
SET title = 'JavaScript: Complete Browser and Server-Side Development',
    description = 'One complete JavaScript course: language fundamentals, browser APIs, Node.js, npm tooling, REST APIs, PostgreSQL integration, and a full-stack application project. React and Vue remain separate framework courses.'
WHERE slug = 'javascript-foundations-beginners';
