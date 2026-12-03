DELETE FROM course_roadmap_courses
WHERE roadmap_id = (SELECT id FROM course_roadmaps WHERE slug = 'full-stack-developer');

INSERT INTO course_roadmap_courses (roadmap_id, course_id, sort_order, track_title)
SELECT roadmap.id, course.id, seed.sort_order, seed.track_title
FROM (VALUES
  ('internet-web-foundations', 1, 'Web foundations'),
  ('html-foundations-beginners', 2, 'Frontend foundations'),
  ('css-foundations-beginners', 3, 'Frontend foundations'),
  ('javascript-foundations-beginners', 4, 'Frontend foundations'),
  ('git-version-control', 5, 'Developer workflow'),
  ('javascript-tooling-packages', 6, 'Developer workflow'),
  ('react-frontend-beginners', 7, 'Choose a frontend framework'),
  ('vue-frontend-beginners', 8, 'Choose a frontend framework'),
  ('nodejs-backend-beginners', 9, 'JavaScript + Node.js'),
  ('java-foundations-beginners', 10, 'Java + Spring Boot'),
  ('spring-boot-backend-beginners', 11, 'Java + Spring Boot'),
  ('python-foundations-beginners', 12, 'Python + FastAPI'),
  ('python-fastapi-backend-beginners', 13, 'Python + FastAPI'),
  ('sql-foundations-beginners', 14, 'Data and integration'),
  ('fullstack-javascript-capstone', 15, 'Data and integration')
) AS seed(course_slug, sort_order, track_title)
JOIN course_roadmaps roadmap ON roadmap.slug = 'full-stack-developer'
JOIN courses course ON course.slug = seed.course_slug AND course.status = 'published'
ON CONFLICT (roadmap_id, course_id) DO UPDATE
SET sort_order = EXCLUDED.sort_order,
    track_title = EXCLUDED.track_title;
