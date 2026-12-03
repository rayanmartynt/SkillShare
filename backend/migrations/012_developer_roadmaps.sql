ALTER TABLE course_roadmaps
  ADD COLUMN IF NOT EXISTS roadmap_type text NOT NULL DEFAULT 'skill_based'
  CHECK (roadmap_type IN ('role_based', 'skill_based'));

ALTER TABLE course_roadmap_courses
  ADD COLUMN IF NOT EXISTS track_title text NOT NULL DEFAULT 'Core Foundations';

UPDATE course_roadmap_courses
SET track_title = 'Core Foundations'
WHERE track_title IS NULL OR track_title = '';

UPDATE course_roadmaps
SET roadmap_type = CASE
  WHEN slug IN ('frontend-foundations', 'backend-developer', 'full-stack-developer') THEN 'role_based'
  ELSE 'skill_based'
END;

UPDATE course_roadmaps
SET title = 'Frontend Developer',
    description = 'Build the browser fundamentals first, then choose a React or Vue specialization.'
WHERE slug = 'frontend-foundations';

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
SELECT publisher.id, seed.title, seed.slug, seed.description, seed.category, seed.level,
       'published', seed.estimated_minutes, true, 0
FROM users publisher
CROSS JOIN (VALUES
  ('React Frontend: Components to Applications', 'react-frontend-beginners', 'Web Development', 'beginner', 150,
   'Learn components, JSX, props, state, events, forms, effects, and API-driven interfaces. A JavaScript and HTML foundation is recommended.'),
  ('Vue Frontend: Components to Applications', 'vue-frontend-beginners', 'Web Development', 'beginner', 150,
   'Learn Vue templates, single-file components, reactivity, props, events, forms, routing concepts, and API-driven interfaces.'),
  ('Node.js Backend: APIs and PostgreSQL', 'nodejs-backend-beginners', 'Programming', 'beginner', 180,
   'Build server-side JavaScript foundations with Node.js, Express, REST APIs, validation, PostgreSQL, testing, and deployment basics.'),
  ('Java Backend: Spring Boot APIs', 'spring-boot-backend-beginners', 'Programming', 'intermediate', 180,
   'Apply Java fundamentals to Spring Boot services, request validation, persistence, authentication concepts, testing, and deployment.'),
  ('Python Backend: FastAPI Services', 'python-fastapi-backend-beginners', 'Programming', 'intermediate', 180,
   'Build Python web APIs with FastAPI, Pydantic validation, persistence, authentication concepts, tests, and deployment basics.'),
  ('C Foundations: Systems Programming', 'c-systems-programming-beginners', 'Programming', 'beginner', 150,
   'Learn C compilation, functions, arrays, pointers, structs, memory ownership, and file input/output through small systems exercises.'),
  ('C++ Foundations: Modern Programming', 'cpp-systems-programming-beginners', 'Programming', 'beginner', 160,
   'Learn modern C++ types, functions, classes, standard-library containers, RAII, error handling, and testing foundations.'),
  ('Full-Stack JavaScript: Build and Ship an App', 'fullstack-javascript-capstone', 'Web Development', 'intermediate', 200,
   'Connect a React interface, Node.js REST API, and PostgreSQL database. Practice validation, authentication boundaries, tests, configuration, and deployment planning.')
) AS seed(title, slug, category, level, estimated_minutes, description)
WHERE publisher.email = 'course-team@skillshare.invalid'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO course_modules (course_id, title, sort_order)
SELECT course.id, seed.title, seed.sort_order
FROM (VALUES
  ('react-frontend-beginners', 'Components and data flow', 1),
  ('react-frontend-beginners', 'Interaction and application data', 2),
  ('vue-frontend-beginners', 'Templates and components', 1),
  ('vue-frontend-beginners', 'Application state and data', 2),
  ('nodejs-backend-beginners', 'Node.js and HTTP services', 1),
  ('nodejs-backend-beginners', 'Data, reliability, and operations', 2),
  ('spring-boot-backend-beginners', 'Spring applications and REST', 1),
  ('spring-boot-backend-beginners', 'Persistence and production readiness', 2),
  ('python-fastapi-backend-beginners', 'FastAPI and validated requests', 1),
  ('python-fastapi-backend-beginners', 'Persistence and production readiness', 2),
  ('c-systems-programming-beginners', 'C language and memory', 1),
  ('c-systems-programming-beginners', 'Data and file operations', 2),
  ('cpp-systems-programming-beginners', 'Modern C++ language basics', 1),
  ('cpp-systems-programming-beginners', 'Types, resources, and testing', 2),
  ('fullstack-javascript-capstone', 'Plan and connect the application', 1),
  ('fullstack-javascript-capstone', 'Test, secure, and ship', 2)
) AS seed(course_slug, title, sort_order)
JOIN courses course ON course.slug = seed.course_slug
WHERE NOT EXISTS (
  SELECT 1 FROM course_modules existing
  WHERE existing.course_id = course.id AND existing.sort_order = seed.sort_order
);

INSERT INTO lessons (
  module_id, title, content_type, notes, sort_order, duration_minutes,
  example_language, example_code, example_output
)
SELECT module.id, seed.title, 'article', seed.notes, seed.lesson_order, 25,
       seed.example_language, seed.example_code, seed.example_output
FROM (VALUES
  ('react-frontend-beginners', 1, 1, 'React components and JSX', 'A React component is a JavaScript function that returns a description of UI. JSX looks like markup but is compiled as JavaScript; return one parent element and use className for CSS classes. Keep components small and give each component a clear responsibility.', 'react', $code$function Welcome() {
  return <h1>Hello, React</h1>;
}$code$, 'A React heading that reads Hello, React.'),
  ('react-frontend-beginners', 1, 2, 'Props and reusable components', 'Props pass read-only data from a parent to a child. Destructure the values a component needs, provide sensible defaults where appropriate, and render collections with stable keys. Do not mutate props: send an event to the owner when a child needs a change.', 'react', $code$function CourseCard({ title, level }) {
  return <article><h2>{title}</h2><p>{level}</p></article>;
}$code$, 'A reusable course card renders its title and level.'),
  ('react-frontend-beginners', 2, 1, 'State, events, and forms', 'Use state for values that change during interaction. A state setter schedules a render; do not mutate arrays or objects in place. Connect form controls to state when the interface needs the current value and validate input with clear, accessible feedback.', 'react', $code$const [count, setCount] = useState(0);
return <button onClick={() => setCount(count + 1)}>Count: {count}</button>;$code$, 'A button displays a count that increases when clicked.'),
  ('react-frontend-beginners', 2, 2, 'Effects, APIs, and a project', 'Effects synchronize a component with an external system, such as a network request. Prefer framework data-fetching tools when available; handle loading, empty, and error states and clean up obsolete requests. Project: build a searchable course catalog with responsive cards and a detail view.', 'react', $code$useEffect(() => {
  const controller = new AbortController();
  fetch("/api/courses", { signal: controller.signal });
  return () => controller.abort();
}, []);$code$, 'A React effect requests course data and cancels the request when it is no longer needed.'),

  ('vue-frontend-beginners', 1, 1, 'Vue templates and single-file components', 'Vue templates connect data and behavior to HTML. Single-file components keep a template, script, and styles together. Use semantic HTML, keep component responsibilities focused, and let Vue bind values instead of manually editing the DOM.', 'vue', $code$<template>
  <h1>{{ title }}</h1>
</template>
<script setup>
const title = 'Hello, Vue';
</script>$code$, 'A Vue template renders a heading that reads Hello, Vue.'),
  ('vue-frontend-beginners', 1, 2, 'Reactivity and computed values', 'Vue tracks reactive state and updates the template when that state changes. Use ref for a reactive value in script setup and computed for values derived from other state. Avoid duplicating derived state because it can become inconsistent.', 'vue', $code$const count = ref(0);
const doubled = computed(() => count.value * 2);$code$, 'A reactive count has a derived value twice its size.'),
  ('vue-frontend-beginners', 2, 1, 'Props, events, lists, and forms', 'Props send data into a component and emitted events report user actions back to the parent. Render lists with stable keys. Use v-model for form state and display validation messages in a way assistive technology can discover.', 'vue', $code$<input v-model="search" aria-label="Search courses">
<ul><li v-for="course in courses" :key="course.id">{{ course.title }}</li></ul>$code$, 'A labeled search field filters a keyed list of courses.'),
  ('vue-frontend-beginners', 2, 2, 'Routing, API data, and a project', 'A router maps URLs to views and supports navigation without reloading the whole application. Fetch data through a service, handle loading and failure states, and avoid placing secrets in browser code. Project: create a small learning dashboard with course, search, and detail views.', 'vue', $code$const { data, error, isLoading } = await useFetch('/api/courses');$code$, 'The view can show loading, error, or fetched course data.'),

  ('nodejs-backend-beginners', 1, 1, 'Node.js runtime, modules, and npm', 'Node.js runs JavaScript outside the browser. Use npm scripts and a lockfile to make installs repeatable. Keep configuration in environment variables, validate required settings at startup, and separate request handling from database and business logic.', 'nodejs', $code$import { readFile } from 'node:fs/promises';
const text = await readFile('message.txt', 'utf8');
console.log(text);$code$, 'The server process reads a file and prints its contents.'),
  ('nodejs-backend-beginners', 1, 2, 'HTTP and REST routes with Express', 'An API maps HTTP methods and paths to operations on resources. Use the correct status codes and return consistent JSON. Keep route handlers small, parse and validate request data, and pass unexpected errors to centralized error handling.', 'nodejs', $code$app.get('/api/courses/:id', async (request, response) => {
  response.json({ id: request.params.id });
});$code$, 'GET /api/courses/:id returns a JSON course identifier.'),
  ('nodejs-backend-beginners', 2, 1, 'Validation, PostgreSQL, and safe queries', 'Validate request data at the API boundary and use parameterized SQL for values. Never build SQL by concatenating user input. Use transactions for operations that must succeed together, and keep database credentials on the server.', 'nodejs', $code$const result = await pool.query(
  'SELECT id, title FROM courses WHERE id = $1',
  [courseId]
);$code$, 'A parameterized query safely looks up a course.'),
  ('nodejs-backend-beginners', 2, 2, 'Testing, logging, and deployment basics', 'Test route success, invalid input, missing records, and database failure. Log useful context without passwords, tokens, or private message contents. Use health checks, graceful shutdown, migrations, and environment-specific configuration when deploying.', 'nodejs', $code$app.get('/health', (_request, response) => {
  response.json({ status: 'ok' });
});$code$, 'A health endpoint returns a small status response.'),

  ('spring-boot-backend-beginners', 1, 1, 'Spring Boot application structure', 'Spring Boot configures a Java application from dependencies and conventions. Controllers handle HTTP, services contain application rules, and repositories handle persistence. Dependency injection supplies collaborators; keep responsibilities separate and constructor-injected.', 'java', $code$@RestController
class CourseController {
  @GetMapping("/api/courses")
  List<String> courses() { return List.of("HTML", "Java"); }
}$code$, 'A Spring controller returns a list of course names.'),
  ('spring-boot-backend-beginners', 1, 2, 'REST endpoints and request validation', 'Use clear resource-oriented routes and appropriate HTTP methods. Validate request bodies with constraints and return useful client errors for invalid data. Do not expose internal stack traces or return sensitive fields in API responses.', 'java', $code$record CourseRequest(@NotBlank String title) {}
@PostMapping("/api/courses")
Course create(@Valid @RequestBody CourseRequest request) {
  return service.create(request);
}$code$, 'A validated request creates a course resource.'),
  ('spring-boot-backend-beginners', 2, 1, 'Persistence with JPA and PostgreSQL', 'Map entities carefully and define relationships based on data ownership. Put transaction boundaries around service operations, use migrations to evolve the schema, and avoid returning persistence entities directly as public API responses.', 'java', $code$interface CourseRepository extends JpaRepository<Course, UUID> {
  List<Course> findByPublishedTrue();
}$code$, 'The repository loads only published courses.'),
  ('spring-boot-backend-beginners', 2, 2, 'Authentication, tests, and deployment', 'Protect private endpoints with authentication and role checks. Test controllers, service rules, and repository behavior; include invalid input and access-control cases. Externalize secrets and configure production health checks and database migrations.', 'java', $code$@Test
void rejectsBlankCourseTitle() {
  assertThat(validator.validate(new CourseRequest(" "))).isNotEmpty();
}$code$, 'A validation test confirms blank titles are rejected.'),

  ('python-fastapi-backend-beginners', 1, 1, 'FastAPI app and typed routes', 'FastAPI uses Python type hints to validate inputs and describe an OpenAPI schema. Split routers by resource, keep handlers focused, and use dependency injection for shared services and database sessions.', 'python', $code$from fastapi import FastAPI

app = FastAPI()

@app.get("/api/courses")
async def list_courses():
    return [{"title": "Python"}]$code$, 'GET /api/courses returns JSON course data.'),
  ('python-fastapi-backend-beginners', 1, 2, 'Pydantic validation and error responses', 'Define request models with Pydantic and validate data at the boundary. Return appropriate status codes and clear errors. Validation improves correctness, but authorization must still be checked for every protected resource.', 'python', $code$class CourseInput(BaseModel):
    title: str = Field(min_length=1, max_length=160)$code$, 'Invalid course titles receive a validation error.'),
  ('python-fastapi-backend-beginners', 2, 1, 'Database sessions and migrations', 'Use a database session per request and close it reliably. Parameterize queries, use transactions for multi-step changes, and evolve tables with migrations. Keep connection strings and credentials in server-side environment configuration.', 'python', $code$async with session.begin():
    session.add(Course(title=course.title))$code$, 'A database transaction stores a validated course.'),
  ('python-fastapi-backend-beginners', 2, 2, 'Authentication, testing, and deployment', 'Require authentication for private operations and check ownership or roles on each resource. Test successful requests, validation failures, unauthenticated access, and database errors. Configure trusted origins, secrets, logging, and health checks before deployment.', 'python', $code$def test_course_title_validation():
    assert CourseInput(title="Python").title == "Python"$code$, 'A test verifies valid request data is accepted.'),

  ('c-systems-programming-beginners', 1, 1, 'Compile and run a C program', 'C source code is compiled into a native program. Learn the compiler, warnings, and the edit-compile-run loop. Keep declarations explicit, initialize variables, and treat compiler warnings as useful feedback rather than noise.', 'c', $code$#include <stdio.h>

int main(void) {
    puts("Hello, C");
    return 0;
}$code$, 'The program prints Hello, C.'),
  ('c-systems-programming-beginners', 1, 2, 'Functions, arrays, and pointers', 'Functions make data flow explicit through parameters and return values. Arrays store contiguous elements, and a pointer refers to an object address. Check array bounds and understand which function owns and may modify the referenced data.', 'c', $code$int sum(const int values[], size_t length) {
    int total = 0;
    for (size_t i = 0; i < length; i++) total += values[i];
    return total;
}$code$, 'The function returns the sum of an array.'),
  ('c-systems-programming-beginners', 2, 1, 'Structs, allocation, and memory ownership', 'Structs group related fields. Dynamically allocated memory must have a clear owner and be released exactly once. Check allocation results, avoid use-after-free and out-of-bounds access, and use tools such as sanitizers during development.', 'c', $code$struct Point { int x; int y; };
struct Point origin = { .x = 0, .y = 0 };$code$, 'A Point value stores two integer coordinates.'),
  ('c-systems-programming-beginners', 2, 2, 'Files, errors, and a small CLI project', 'Check file and system-call return values and report errors to the user. Design command-line tools to handle missing files and malformed input. Project: parse a text file of measurements, validate each line, and print a summary.', 'c', $code$FILE *file = fopen("data.txt", "r");
if (file == NULL) {
    perror("data.txt");
}$code$, 'The program reports a helpful error if the file cannot be opened.'),

  ('cpp-systems-programming-beginners', 1, 1, 'Compile C++ and use standard types', 'Modern C++ programs use standard-library types such as std::string and std::vector instead of hand-managed arrays for everyday tasks. Compile with warnings enabled and choose descriptive types and names.', 'cpp', $code$#include <iostream>
#include <string>

int main() {
    std::string language = "C++";
    std::cout << "Hello, " << language << '\\n';
}$code$, 'The program prints Hello, C++.'),
  ('cpp-systems-programming-beginners', 1, 2, 'Functions, references, and const', 'Pass small values directly, use const references for larger read-only objects, and use references when a function intentionally updates a caller value. Prefer clear function contracts and avoid dangling references to local variables.', 'cpp', $code$int total(const std::vector<int>& values) {
    int result = 0;
    for (int value : values) result += value;
    return result;
}$code$, 'The function returns the total of the vector values.'),
  ('cpp-systems-programming-beginners', 2, 1, 'Classes, containers, and RAII', 'Classes package invariants with behavior. Standard containers manage their own memory, and RAII ties resource lifetime to object lifetime. Prefer automatic objects and smart pointers to raw owning pointers; document ownership where borrowing is necessary.', 'cpp', $code$class Course {
public:
    explicit Course(std::string title) : title_(std::move(title)) {}
    const std::string& title() const { return title_; }
private:
    std::string title_;
};$code$, 'A Course object owns its title and exposes read-only access.'),
  ('cpp-systems-programming-beginners', 2, 2, 'Errors, tests, and a small project', 'Represent expected failures clearly and avoid silently swallowing errors. Test boundary cases and use sanitizers and a debugger when investigating defects. Project: build a command-line course tracker using standard containers and a small set of focused classes.', 'cpp', $code$std::vector<std::string> courses{"HTML", "C++"};
for (const auto& course : courses) {
    std::cout << course << '\\n';
}$code$, 'The program prints each course on a separate line.'),

  ('fullstack-javascript-capstone', 1, 1, 'Plan the frontend, API, and database contract', 'Sketch the user journey and define the API contract before wiring components. Identify resources, fields, validation rules, and error states. Choose one source of truth for each piece of data and keep browser code separate from server-only configuration.', 'javascript', $code$const course = {
  id: "course-1",
  title: "Frontend Foundations",
  progressPercent: 40
};$code$, 'A course data shape shared between API and interface design.'),
  ('fullstack-javascript-capstone', 1, 2, 'Build REST endpoints and persistent data', 'Implement resource routes with request validation, parameterized database queries, and transactions where needed. Keep database access on the server. Return only fields the client needs and choose status codes that let the UI explain failures.', 'nodejs', $code$GET /api/courses
POST /api/courses
GET /api/courses/:id$code$, 'A small REST API exposes create and read operations for courses.'),
  ('fullstack-javascript-capstone', 2, 1, 'Connect React, authentication, and authorization', 'Connect the interface through a typed API client and provide loading, empty, error, and success states. Authenticate users on the server and authorize each operation against the requested resource. Never trust a user ID supplied by the browser or store server secrets in frontend code.', 'react', $code$async function loadCourses() {
  const response = await fetch('/api/courses', { credentials: 'include' });
  if (!response.ok) throw new Error('Could not load courses');
  return response.json();
}$code$, 'The interface loads course data and handles an unsuccessful API response.'),
  ('fullstack-javascript-capstone', 2, 2, 'Test, configure, and deploy the application', 'Add integration tests for the UI-to-API contract, server validation, and persistence. Configure secrets outside source control, apply database migrations, enable production logging and health checks, and deploy frontend and backend with the correct API origin. Verify the deployed app from a fresh browser session.', 'nodejs', $code$if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}$code$, 'The server fails clearly when required configuration is missing.')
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
    'react-frontend-beginners', 'vue-frontend-beginners', 'nodejs-backend-beginners',
    'spring-boot-backend-beginners', 'python-fastapi-backend-beginners',
    'c-systems-programming-beginners', 'cpp-systems-programming-beginners',
    'fullstack-javascript-capstone'
  )
  AND lesson.exercises = '[]'::jsonb;

INSERT INTO course_roadmaps (slug, title, description, roadmap_type)
VALUES
  ('backend-developer', 'Backend Developer', 'Choose a backend language track, then learn APIs, databases, testing, and deployment.', 'role_based'),
  ('full-stack-developer', 'Full-Stack Developer', 'Build a complete web application by connecting frontend, backend, and database skills.', 'role_based')
ON CONFLICT (slug) DO UPDATE
SET title = EXCLUDED.title,
    description = EXCLUDED.description,
    roadmap_type = EXCLUDED.roadmap_type;

UPDATE course_roadmaps
SET roadmap_type = 'role_based'
WHERE slug = 'frontend-foundations';

DELETE FROM course_roadmap_courses link
USING course_roadmaps roadmap
WHERE roadmap.id = link.roadmap_id
  AND roadmap.slug IN ('frontend-foundations', 'backend-developer', 'full-stack-developer');

INSERT INTO course_roadmap_courses (roadmap_id, course_id, sort_order, track_title)
SELECT roadmap.id, course.id, seed.sort_order, seed.track_title
FROM (VALUES
  ('frontend-foundations', 'html-foundations-beginners', 1, 'Core web foundations'),
  ('frontend-foundations', 'css-foundations-beginners', 2, 'Core web foundations'),
  ('frontend-foundations', 'javascript-foundations-beginners', 3, 'Core web foundations'),
  ('frontend-foundations', 'html-practice-intermediate', 4, 'Core web foundations'),
  ('frontend-foundations', 'responsive-css-intermediate', 5, 'Core web foundations'),
  ('frontend-foundations', 'javascript-dom-apis-intermediate', 6, 'Core web foundations'),
  ('frontend-foundations', 'react-frontend-beginners', 7, 'React specialization'),
  ('frontend-foundations', 'vue-frontend-beginners', 8, 'Vue specialization'),

  ('backend-developer', 'nodejs-backend-beginners', 1, 'JavaScript and Node.js'),
  ('backend-developer', 'java-foundations-beginners', 2, 'Java and Spring Boot'),
  ('backend-developer', 'java-practice-intermediate', 3, 'Java and Spring Boot'),
  ('backend-developer', 'spring-boot-backend-beginners', 4, 'Java and Spring Boot'),
  ('backend-developer', 'python-foundations-beginners', 5, 'Python and FastAPI'),
  ('backend-developer', 'python-practice-intermediate', 6, 'Python and FastAPI'),
  ('backend-developer', 'python-fastapi-backend-beginners', 7, 'Python and FastAPI'),
  ('backend-developer', 'c-systems-programming-beginners', 8, 'C systems programming'),
  ('backend-developer', 'cpp-systems-programming-beginners', 9, 'C++ systems programming'),
  ('backend-developer', 'sql-foundations-beginners', 10, 'Databases and SQL'),
  ('backend-developer', 'sql-practice-intermediate', 11, 'Databases and SQL'),

  ('full-stack-developer', 'html-foundations-beginners', 1, 'Frontend foundations'),
  ('full-stack-developer', 'css-foundations-beginners', 2, 'Frontend foundations'),
  ('full-stack-developer', 'javascript-foundations-beginners', 3, 'Frontend foundations'),
  ('full-stack-developer', 'html-practice-intermediate', 4, 'Frontend foundations'),
  ('full-stack-developer', 'responsive-css-intermediate', 5, 'Frontend foundations'),
  ('full-stack-developer', 'javascript-dom-apis-intermediate', 6, 'Frontend foundations'),
  ('full-stack-developer', 'react-frontend-beginners', 7, 'Frontend framework options'),
  ('full-stack-developer', 'vue-frontend-beginners', 8, 'Frontend framework options'),
  ('full-stack-developer', 'nodejs-backend-beginners', 9, 'Backend language options'),
  ('full-stack-developer', 'java-foundations-beginners', 10, 'Backend language options'),
  ('full-stack-developer', 'java-practice-intermediate', 11, 'Backend language options'),
  ('full-stack-developer', 'spring-boot-backend-beginners', 12, 'Backend language options'),
  ('full-stack-developer', 'python-foundations-beginners', 13, 'Backend language options'),
  ('full-stack-developer', 'python-practice-intermediate', 14, 'Backend language options'),
  ('full-stack-developer', 'python-fastapi-backend-beginners', 15, 'Backend language options'),
  ('full-stack-developer', 'sql-foundations-beginners', 16, 'Databases and SQL'),
  ('full-stack-developer', 'sql-practice-intermediate', 17, 'Databases and SQL'),
  ('full-stack-developer', 'fullstack-javascript-capstone', 18, 'Integration project')
) AS seed(roadmap_slug, course_slug, sort_order, track_title)
JOIN course_roadmaps roadmap ON roadmap.slug = seed.roadmap_slug
JOIN courses course ON course.slug = seed.course_slug
ON CONFLICT (roadmap_id, course_id) DO UPDATE
SET sort_order = EXCLUDED.sort_order,
    track_title = EXCLUDED.track_title;
