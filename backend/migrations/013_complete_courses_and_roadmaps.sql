DO $$
DECLARE
  course_pair record;
  target_course_id uuid;
  source_course_id uuid;
  first_new_module_order integer;
BEGIN
  FOR course_pair IN
    SELECT * FROM (VALUES
      ('html-foundations-beginners', 'html-practice-intermediate'),
      ('css-foundations-beginners', 'responsive-css-intermediate'),
      ('javascript-foundations-beginners', 'javascript-dom-apis-intermediate'),
      ('java-foundations-beginners', 'java-practice-intermediate'),
      ('python-foundations-beginners', 'python-practice-intermediate'),
      ('sql-foundations-beginners', 'sql-practice-intermediate')
    ) AS pairs(target_slug, source_slug)
  LOOP
    SELECT id INTO target_course_id FROM courses WHERE slug = course_pair.target_slug;
    SELECT id INTO source_course_id FROM courses WHERE slug = course_pair.source_slug;
    IF target_course_id IS NULL OR source_course_id IS NULL THEN
      RAISE EXCEPTION 'Cannot consolidate missing course pair: %, %',
        course_pair.target_slug, course_pair.source_slug;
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

    DELETE FROM course_enrollments WHERE course_id = source_course_id;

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

    DELETE FROM course_roadmap_courses WHERE course_id = source_course_id;
    UPDATE courses SET status = 'archived' WHERE id = source_course_id;
  END LOOP;
END $$;

UPDATE courses course
SET title = seed.title,
    description = seed.description,
    level = 'beginner',
    is_free = true,
    price_cents = 0
FROM (VALUES
  ('html-foundations-beginners', 'HTML: Complete Web Page Foundations',
   'One complete HTML course: documents, editors, elements, attributes, text, links, images, tables, semantic landmarks, forms, accessibility, metadata, validation, and practical page projects.'),
  ('css-foundations-beginners', 'CSS: Complete Styling and Responsive Design',
   'One complete CSS course: syntax, selectors, cascade, box model, typography, colors, Flexbox, Grid, responsive design, design tokens, architecture, accessibility, and practical layouts.'),
  ('javascript-foundations-beginners', 'JavaScript: Complete Browser Programming',
   'One complete JavaScript course: values, variables, decisions, loops, functions, arrays, objects, DOM, events, accessible forms, async requests, debugging, and practical browser projects.'),
  ('java-foundations-beginners', 'Java: Complete Programming and Backend Foundations',
   'One complete Java course: syntax, types, control flow, methods, arrays, classes, object-oriented design, exceptions, collections, and an introduction to backend APIs.'),
  ('python-foundations-beginners', 'Python: Complete Programming and Backend Foundations',
   'One complete Python course: syntax, types, decisions, loops, functions, lists, dictionaries, files, modules, exceptions, classes, and an introduction to backend APIs.'),
  ('sql-foundations-beginners', 'SQL: Complete Database Querying',
   'One complete SQL course: tables, SELECT, filtering, sorting, inserts, updates, joins, aggregates, grouping, subqueries, and practical data analysis.')
) AS seed(slug, title, description)
WHERE course.slug = seed.slug;

UPDATE course_modules module
SET title = CASE course.slug
  WHEN 'html-foundations-beginners' THEN CASE module.sort_order
    WHEN 1 THEN 'HTML documents and editors'
    WHEN 2 THEN 'Elements, attributes, and text'
    WHEN 3 THEN 'Semantic HTML and accessibility'
    WHEN 4 THEN 'Forms, metadata, and projects'
  END
  WHEN 'css-foundations-beginners' THEN CASE module.sort_order
    WHEN 1 THEN 'CSS basics, selectors, and the box model'
    WHEN 2 THEN 'Typography, color, and Flexbox'
    WHEN 3 THEN 'Responsive layouts with Grid'
    WHEN 4 THEN 'Design systems, architecture, and accessibility'
  END
  WHEN 'javascript-foundations-beginners' THEN CASE module.sort_order
    WHEN 1 THEN 'Values, variables, and control flow'
    WHEN 2 THEN 'Functions and data structures'
    WHEN 3 THEN 'DOM and browser interactions'
    WHEN 4 THEN 'Async JavaScript and projects'
  END
  WHEN 'java-foundations-beginners' THEN CASE module.sort_order
    WHEN 1 THEN 'Java syntax and first programs'
    WHEN 2 THEN 'Variables, types, and decisions'
    WHEN 3 THEN 'Loops, methods, and arrays'
    WHEN 4 THEN 'Classes and object-oriented design'
    WHEN 5 THEN 'Encapsulation and inheritance'
    WHEN 6 THEN 'Exceptions and collections'
  END
  WHEN 'python-foundations-beginners' THEN CASE module.sort_order
    WHEN 1 THEN 'Python syntax and first programs'
    WHEN 2 THEN 'Types, decisions, and iteration'
    WHEN 3 THEN 'Loops, lists, and functions'
    WHEN 4 THEN 'Dictionaries and comprehensions'
    WHEN 5 THEN 'Files and exceptions'
    WHEN 6 THEN 'Modules, classes, and projects'
  END
  WHEN 'sql-foundations-beginners' THEN CASE module.sort_order
    WHEN 1 THEN 'SQL basics and SELECT'
    WHEN 2 THEN 'Filtering and sorting'
    WHEN 3 THEN 'Changing table data'
    WHEN 4 THEN 'Joining related tables'
    WHEN 5 THEN 'Grouping and aggregate functions'
    WHEN 6 THEN 'Subqueries and analysis projects'
  END
  ELSE module.title
END
FROM courses course
WHERE module.course_id = course.id
  AND course.slug IN (
    'html-foundations-beginners', 'css-foundations-beginners',
    'javascript-foundations-beginners', 'java-foundations-beginners',
    'python-foundations-beginners', 'sql-foundations-beginners'
  );

INSERT INTO users (email, password_hash)
VALUES ('course-team@skillshare.invalid', '!managed-course-publisher-no-login!')
ON CONFLICT (email) DO NOTHING;

INSERT INTO profiles (user_id, username, full_name, role)
SELECT id, 'skillshare_courses', 'SkillShare Course Team', 'creator'
FROM users
WHERE email = 'course-team@skillshare.invalid'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO courses (
  creator_id, title, slug, description, category, level, status, estimated_minutes, is_free, price_cents
)
SELECT publisher.id, seed.title, seed.slug, seed.description, seed.category, 'beginner',
       'published', seed.estimated_minutes, true, 0
FROM users publisher
CROSS JOIN (VALUES
  ('Internet and Web Foundations', 'internet-web-foundations', 'Web Development', 'Understand browsers, servers, HTTP, URLs, domains, DNS, and hosting before building for the web.', 90),
  ('Git and Version Control', 'git-version-control', 'Web Development', 'Learn repositories, commits, branches, merges, remotes, and collaborative workflows with Git.', 90),
  ('JavaScript Tooling and Package Managers', 'javascript-tooling-packages', 'Web Development', 'Use Node.js, npm, package manifests, dependencies, scripts, lockfiles, and development servers in frontend projects.', 90),
  ('TypeScript for Frontend Developers', 'typescript-frontend-foundations', 'Web Development', 'Add types to JavaScript applications with type annotations, interfaces, unions, narrowing, and typed API data.', 100),
  ('Frontend Testing, Accessibility, and Performance', 'frontend-quality-foundations', 'Web Development', 'Test user journeys, build accessible interfaces, improve loading performance, and prepare frontend projects for production.', 110)
) AS seed(title, slug, category, description, estimated_minutes)
WHERE publisher.email = 'course-team@skillshare.invalid'
ON CONFLICT (slug) DO UPDATE
SET title = EXCLUDED.title,
    description = EXCLUDED.description,
    level = EXCLUDED.level,
    status = 'published',
    is_free = true,
    price_cents = 0;

INSERT INTO course_modules (course_id, title, sort_order)
SELECT course.id, seed.module_title, seed.module_order
FROM (VALUES
  ('internet-web-foundations', 'How the web works', 1),
  ('internet-web-foundations', 'HTTP, DNS, domains, and hosting', 2),
  ('git-version-control', 'Local version control', 1),
  ('git-version-control', 'Branches and collaboration', 2),
  ('javascript-tooling-packages', 'Node.js and npm', 1),
  ('javascript-tooling-packages', 'Dependencies and frontend tooling', 2),
  ('typescript-frontend-foundations', 'Types and JavaScript compatibility', 1),
  ('typescript-frontend-foundations', 'Typed application data', 2),
  ('frontend-quality-foundations', 'Accessible interface foundations', 1),
  ('frontend-quality-foundations', 'Testing, performance, and deployment', 2)
) AS seed(course_slug, module_title, module_order)
JOIN courses course ON course.slug = seed.course_slug
WHERE NOT EXISTS (
  SELECT 1 FROM course_modules existing
  WHERE existing.course_id = course.id AND existing.sort_order = seed.module_order
);

INSERT INTO lessons (
  module_id, title, content_type, notes, sort_order, duration_minutes,
  example_language, example_code, example_output
)
SELECT module.id, seed.title, 'article', seed.notes, seed.lesson_order, 20,
       seed.example_language, seed.example_code, seed.example_output
FROM (VALUES
  ('internet-web-foundations', 1, 1, 'Browsers, clients, and servers', 'A browser is a client: it sends requests to a server and renders the response. A web page commonly combines HTML for structure, CSS for presentation, and JavaScript for interaction. DevTools helps inspect network requests, document structure, styles, and console errors.', 'text', 'Browser -> HTTP request -> Web server
Browser <- HTTP response <- Web server', 'A client and server exchange requests and responses.'),
  ('internet-web-foundations', 1, 2, 'URLs, HTTP, and HTTPS', 'A URL identifies a resource and may include a scheme, host, path, and query. HTTP defines request methods and status codes. HTTPS protects transport using TLS, but application code must still validate requests and authorize access to private data.', 'text', 'GET https://example.com/courses
200 OK', 'The server returns the requested course list.'),
  ('internet-web-foundations', 2, 1, 'Domains and DNS', 'A domain is a human-readable name. DNS resolves names to records such as IP addresses; recursive resolvers and caching make lookups efficient. DNS is not the same as hosting: it directs clients to an address but does not store the site itself.', 'text', 'learn.example.com -> DNS lookup -> server address', 'The browser resolves the domain before connecting.'),
  ('internet-web-foundations', 2, 2, 'Hosting, browsers, and a web request', 'Hosting provides computing and storage that serves an application. A deployment may use a CDN for static assets and an application server for dynamic requests. Compare status codes, headers, and timing in DevTools when a page fails to load.', 'text', 'Browser -> DNS -> HTTPS -> CDN or application server', 'The browser reaches the hosted application.'),

  ('git-version-control', 1, 1, 'Git repositories and commits', 'Git records snapshots of tracked files. A commit has an author, message, parent, and content; it is not the same thing as a remote backup. Configure a .gitignore file and never commit credentials, private keys, or local environment files.', 'text', 'git init
git add .
git commit -m "Create course page"', 'A local repository records the first project snapshot.'),
  ('git-version-control', 1, 2, 'Inspecting and comparing changes', 'Check the working tree before committing. Use status to see changed files and diff to inspect edits. Stage focused changes so each commit communicates one logical update. Revert only changes you understand and keep uncommitted user work intact.', 'text', 'git status
git diff
git add src/App.jsx', 'You can review and stage a specific file.'),
  ('git-version-control', 2, 1, 'Branches, merges, and conflicts', 'Branches let work proceed independently. Create a small feature branch, commit changes, then merge or open a review. When edits conflict, inspect both versions and resolve the intended behavior rather than choosing a side blindly.', 'text', 'git switch -c feature/course-search
git merge main', 'The feature branch can be integrated after review.'),
  ('git-version-control', 2, 2, 'Remotes and collaboration', 'A remote is a named reference to another repository, such as a hosted Git service. Pull before collaborative work, push your branch, and open a review request. GitHub, GitLab, and Bitbucket host repositories and add review and automation features.', 'text', 'git remote add origin https://example.com/team/app.git
git push -u origin main', 'The local branch is published to a remote repository.'),

  ('javascript-tooling-packages', 1, 1, 'Node.js, npm, and package.json', 'Node.js runs JavaScript tools outside a browser. npm installs packages and runs project scripts. package.json describes project metadata, dependencies, and commands. Keep package versions and scripts reviewed, and use npm.cmd on Windows PowerShell when npm is not on PATH.', 'javascript', '{\n  "scripts": { "dev": "vite", "build": "tsc -b && vite build" }\n}', 'npm run dev starts the configured development server.'),
  ('javascript-tooling-packages', 1, 2, 'Dependencies, lockfiles, and security', 'Production dependencies are required by the app; development dependencies support tools. A lockfile records the resolved dependency tree for repeatable installs. Review dependency changes, keep packages updated, and do not install unknown scripts without checking their source and permissions.', 'javascript', 'npm install
npm run build', 'The package manager installs locked dependencies and runs the build.'),
  ('javascript-tooling-packages', 2, 1, 'Build tools and development servers', 'A development server speeds feedback with local assets and reloads. A bundler prepares optimized production output. Keep source code separate from generated output and understand which command builds the distributable app.', 'javascript', 'npm run dev
npm run build
npm run preview', 'Development, production build, and local preview use separate commands.'),
  ('javascript-tooling-packages', 2, 2, 'Choosing packages and managing scripts', 'Prefer browser APIs and small dependencies when they solve the problem. Read package documentation, check maintenance and compatibility, and include only needed scripts. Use the same package manager consistently so lockfiles do not drift.', 'javascript', '{
  "scripts": { "lint": "eslint .", "test": "vitest run" }
}', 'A project exposes repeatable lint and test commands.'),

  ('typescript-frontend-foundations', 1, 1, 'Types, interfaces, and unions', 'TypeScript checks JavaScript before runtime. Annotate important public interfaces, use interfaces or type aliases to describe data, and represent alternatives with union types. Types do not validate data arriving over the network; validate runtime input too.', 'typescript', 'type Course = { id: string; title: string };
const course: Course = { id: "html", title: "HTML" };', 'The compiler checks that the course fields have the expected types.'),
  ('typescript-frontend-foundations', 1, 2, 'Narrowing and safe values', 'Use control flow to narrow unknown values before using them. Prefer unknown over any at untrusted boundaries, and model missing values explicitly. A type assertion does not transform or validate the actual value.', 'typescript', 'function label(value: string | null) {
  return value === null ? "Untitled" : value;
}', 'The result safely handles a missing label.'),
  ('typescript-frontend-foundations', 2, 1, 'Typed component props and events', 'Give component props and callbacks useful types. Let inference handle simple local values and add annotations where they clarify an API or catch mistakes. Keep types aligned with the actual data contract.', 'typescript', 'type Props = { title: string; onOpen: (id: string) => void };', 'The component contract describes a title and an open callback.'),
  ('typescript-frontend-foundations', 2, 2, 'Typed API responses and a project', 'Type declarations document the expected API shape but do not guarantee a response is valid. Parse external data at runtime, handle loading and errors, and build a small typed course browser that can display an empty result.', 'typescript', 'type CourseResponse = { courses: Course[] };
async function load(): Promise<CourseResponse> {
  const response = await fetch("/api/courses");
  if (!response.ok) throw new Error("Request failed");
  return response.json();
}', 'The function returns course data or reports a failed request.'),

  ('frontend-quality-foundations', 1, 1, 'Semantic structure and keyboard access', 'Use semantic landmarks, clear heading structure, labels, and native controls. Ensure all actions work with a keyboard and have visible focus. Provide text alternatives for meaningful images and do not use color as the only way to communicate status.', 'html', '<button type="button">Save course</button>
<label for="search">Search courses</label>
<input id="search" type="search">', 'A keyboard-operable button and explicitly labeled search field.'),
  ('frontend-quality-foundations', 1, 2, 'Accessible forms and feedback', 'Associate labels with controls, group related choices, and describe validation errors in text. Keep focus predictable after submitting forms and expose asynchronous feedback with an appropriate live region.', 'html', '<p role="status">Course saved successfully.</p>', 'Assistive technology can announce the status message.'),
  ('frontend-quality-foundations', 2, 1, 'Component and user-flow testing', 'Test behavior visible to a user rather than private implementation details. Cover a successful path, validation errors, loading, empty results, and failures. Keep test data isolated and avoid coupling assertions to fragile markup structure.', 'javascript', 'expect(screen.getByRole("button", { name: "Save course" })).toBeVisible();', 'The test checks the accessible action a user can take.'),
  ('frontend-quality-foundations', 2, 2, 'Performance, security, and deployment basics', 'Measure before optimizing. Reduce unnecessary assets, split large routes, and provide useful loading states. Avoid unsafe HTML injection, protect secrets from frontend bundles, and verify production builds and accessibility before deploying.', 'javascript', 'npm run lint
npm run test
npm run build', 'The project is checked before publishing its production build.')
) AS seed(course_slug, module_order, lesson_order, title, notes, example_language, example_code, example_output)
JOIN courses course ON course.slug = seed.course_slug
JOIN course_modules module ON module.course_id = course.id AND module.sort_order = seed.module_order
WHERE NOT EXISTS (
  SELECT 1 FROM lessons existing
  WHERE existing.module_id = module.id AND existing.sort_order = seed.lesson_order
);

UPDATE lessons lesson
SET exercises = jsonb_build_array(
  jsonb_build_object(
    'prompt', 'Which topic is this tutorial teaching: ' || lesson.title || '?',
    'options', jsonb_build_array(lesson.title, 'A topic unrelated to this lesson', 'How to skip learning the concept'),
    'correct_index', 0,
    'explanation', 'This lesson focuses on ' || lesson.title || '. Review the example and try changing it.'
  ),
  jsonb_build_object(
    'prompt', 'What is the best way to practice this concept?',
    'options', jsonb_build_array('Run or inspect the example, change one thing, and check the result', 'Copy it without reading it', 'Ignore any errors'),
    'correct_index', 0,
    'explanation', 'Experimenting with a small change helps you understand what the code does.'
  )
)
FROM course_modules module
JOIN courses course ON course.id = module.course_id
WHERE lesson.module_id = module.id
  AND course.slug IN (
    'internet-web-foundations', 'git-version-control', 'javascript-tooling-packages',
    'typescript-frontend-foundations', 'frontend-quality-foundations'
  )
  AND lesson.exercises = '[]'::jsonb;

UPDATE course_roadmaps
SET roadmap_type = 'skill_based'
WHERE slug IN ('responsive-interface-builder', 'javascript-frontend-developer');

DELETE FROM course_roadmap_courses
WHERE roadmap_id IN (
  SELECT id FROM course_roadmaps
  WHERE slug IN (
    'frontend-foundations', 'backend-developer', 'full-stack-developer',
    'java-developer-foundations', 'python-programming-path', 'sql-database-analyst',
    'responsive-interface-builder', 'javascript-frontend-developer'
  )
);

INSERT INTO course_roadmaps (slug, title, description, roadmap_type)
VALUES
  ('backend-developer', 'Backend Developer', 'Choose a backend language and framework, then learn databases, APIs, testing, and production practices.', 'role_based'),
  ('full-stack-developer', 'Full-Stack Developer', 'Learn the browser, choose frontend and backend technologies, connect a database, and build an end-to-end application.', 'role_based')
ON CONFLICT (slug) DO UPDATE
SET title = EXCLUDED.title,
    description = EXCLUDED.description,
    roadmap_type = EXCLUDED.roadmap_type;

UPDATE course_roadmaps
SET title = 'Frontend Developer',
    description = 'Learn how the web works, build with HTML, CSS, and JavaScript, then choose a frontend framework and ship accessible, tested applications.',
    roadmap_type = 'role_based'
WHERE slug = 'frontend-foundations';

INSERT INTO course_roadmap_courses (roadmap_id, course_id, sort_order, track_title)
SELECT roadmap.id, course.id, seed.sort_order, seed.track_title
FROM (VALUES
  ('frontend-foundations', 'internet-web-foundations', 1, 'Web foundations'),
  ('frontend-foundations', 'html-foundations-beginners', 2, 'Core frontend skills'),
  ('frontend-foundations', 'css-foundations-beginners', 3, 'Core frontend skills'),
  ('frontend-foundations', 'javascript-foundations-beginners', 4, 'Core frontend skills'),
  ('frontend-foundations', 'git-version-control', 5, 'Developer workflow'),
  ('frontend-foundations', 'javascript-tooling-packages', 6, 'Developer workflow'),
  ('frontend-foundations', 'typescript-frontend-foundations', 7, 'Developer workflow'),
  ('frontend-foundations', 'react-frontend-beginners', 8, 'Choose a frontend framework'),
  ('frontend-foundations', 'vue-frontend-beginners', 9, 'Choose a frontend framework'),
  ('frontend-foundations', 'frontend-quality-foundations', 10, 'Production quality'),

  ('backend-developer', 'java-foundations-beginners', 1, 'Java + Spring Boot'),
  ('backend-developer', 'spring-boot-backend-beginners', 2, 'Java + Spring Boot'),
  ('backend-developer', 'python-foundations-beginners', 3, 'Python + FastAPI'),
  ('backend-developer', 'python-fastapi-backend-beginners', 4, 'Python + FastAPI'),
  ('backend-developer', 'javascript-foundations-beginners', 5, 'JavaScript + Node.js'),
  ('backend-developer', 'nodejs-backend-beginners', 6, 'JavaScript + Node.js'),
  ('backend-developer', 'c-systems-programming-beginners', 7, 'C systems programming'),
  ('backend-developer', 'cpp-systems-programming-beginners', 8, 'C++ systems programming'),
  ('backend-developer', 'sql-foundations-beginners', 9, 'Databases and SQL'),

  ('full-stack-developer', 'internet-web-foundations', 1, 'Web foundations'),
  ('full-stack-developer', 'html-foundations-beginners', 2, 'Frontend foundations'),
  ('full-stack-developer', 'css-foundations-beginners', 3, 'Frontend foundations'),
  ('full-stack-developer', 'javascript-foundations-beginners', 4, 'Frontend foundations'),
  ('full-stack-developer', 'git-version-control', 5, 'Developer workflow'),
  ('full-stack-developer', 'javascript-tooling-packages', 6, 'Developer workflow'),
  ('full-stack-developer', 'react-frontend-beginners', 7, 'Choose a frontend framework'),
  ('full-stack-developer', 'vue-frontend-beginners', 8, 'Choose a frontend framework'),
  ('full-stack-developer', 'nodejs-backend-beginners', 9, 'Choose a backend technology'),
  ('full-stack-developer', 'spring-boot-backend-beginners', 10, 'Choose a backend technology'),
  ('full-stack-developer', 'python-fastapi-backend-beginners', 11, 'Choose a backend technology'),
  ('full-stack-developer', 'sql-foundations-beginners', 12, 'Data and integration'),
  ('full-stack-developer', 'fullstack-javascript-capstone', 13, 'Data and integration'),

  ('responsive-interface-builder', 'html-foundations-beginners', 1, 'HTML and CSS'),
  ('responsive-interface-builder', 'css-foundations-beginners', 2, 'HTML and CSS'),
  ('javascript-frontend-developer', 'html-foundations-beginners', 1, 'Frontend essentials'),
  ('javascript-frontend-developer', 'css-foundations-beginners', 2, 'Frontend essentials'),
  ('javascript-frontend-developer', 'javascript-foundations-beginners', 3, 'Frontend essentials'),
  ('javascript-frontend-developer', 'react-frontend-beginners', 4, 'Framework specialization')
) AS seed(roadmap_slug, course_slug, sort_order, track_title)
JOIN course_roadmaps roadmap ON roadmap.slug = seed.roadmap_slug
JOIN courses course ON course.slug = seed.course_slug AND course.status = 'published'
ON CONFLICT (roadmap_id, course_id) DO UPDATE
SET sort_order = EXCLUDED.sort_order,
    track_title = EXCLUDED.track_title;

INSERT INTO course_roadmap_courses (roadmap_id, course_id, sort_order, track_title)
SELECT roadmap.id, course.id, seed.sort_order, 'Complete course'
FROM (VALUES
  ('java-developer-foundations', 'java-foundations-beginners', 1),
  ('python-programming-path', 'python-foundations-beginners', 1),
  ('sql-database-analyst', 'sql-foundations-beginners', 1)
) AS seed(roadmap_slug, course_slug, sort_order)
JOIN course_roadmaps roadmap ON roadmap.slug = seed.roadmap_slug
JOIN courses course ON course.slug = seed.course_slug AND course.status = 'published'
ON CONFLICT (roadmap_id, course_id) DO UPDATE
SET sort_order = EXCLUDED.sort_order,
    track_title = EXCLUDED.track_title;
