CREATE TABLE IF NOT EXISTS course_roadmaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS course_roadmap_courses (
  roadmap_id uuid NOT NULL REFERENCES course_roadmaps(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  sort_order integer NOT NULL CHECK (sort_order > 0),
  PRIMARY KEY (roadmap_id, course_id),
  UNIQUE (roadmap_id, sort_order)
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
SELECT publisher.id, seed.title, seed.slug, seed.description, 'Web Development', seed.level,
       'published', seed.estimated_minutes, true, 0
FROM users publisher
CROSS JOIN (VALUES
  ('HTML Foundations: Build Your First Web Pages', 'html-foundations-beginners',
   'Learn semantic HTML, page structure, links, images, and forms. Finish with an accessible personal profile page.',
   'beginner', 90),
  ('HTML in Practice: Forms and Accessibility', 'html-practice-intermediate',
   'Apply semantic landmarks, accessible forms, tables, metadata, and native validation in a multi-page event site.',
   'intermediate', 100),
  ('CSS Foundations: Style the Web', 'css-foundations-beginners',
   'Learn selectors, the cascade, the box model, typography, Flexbox, and responsive basics while building a course card.',
   'beginner', 110),
  ('Responsive CSS: Layouts and Design Systems', 'responsive-css-intermediate',
   'Build fluid layouts with Grid, custom properties, mobile-first breakpoints, and accessible interaction states.',
   'intermediate', 120),
  ('JavaScript Foundations: Programming for the Browser', 'javascript-foundations-beginners',
   'Learn values, decisions, loops, functions, arrays, and objects through practical browser exercises and a quiz project.',
   'beginner', 120),
  ('JavaScript in Practice: DOM, Events, and APIs', 'javascript-dom-apis-intermediate',
   'Use modern JavaScript for DOM updates, events, form validation, async work, and API requests in a course-search project.',
   'intermediate', 140)
) AS seed(title, slug, description, level, estimated_minutes)
WHERE publisher.email = 'course-team@skillshare.invalid'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO course_modules (course_id, title, sort_order)
SELECT c.id, seed.title, seed.sort_order
FROM (VALUES
  ('html-foundations-beginners', 'Document structure and elements', 1),
  ('html-foundations-beginners', 'Links, images, and forms', 2),
  ('html-practice-intermediate', 'Semantic page architecture', 1),
  ('html-practice-intermediate', 'Accessible forms and project', 2),
  ('css-foundations-beginners', 'Selectors and the box model', 1),
  ('css-foundations-beginners', 'Typography and page layout', 2),
  ('responsive-css-intermediate', 'Fluid and responsive layouts', 1),
  ('responsive-css-intermediate', 'Design tokens and accessibility', 2),
  ('javascript-foundations-beginners', 'Values and control flow', 1),
  ('javascript-foundations-beginners', 'Functions and collections', 2),
  ('javascript-dom-apis-intermediate', 'DOM and interaction', 1),
  ('javascript-dom-apis-intermediate', 'Async requests and project', 2)
) AS seed(course_slug, title, sort_order)
JOIN courses c ON c.slug = seed.course_slug;

INSERT INTO lessons (module_id, title, content_type, notes, sort_order, duration_minutes)
SELECT m.id, seed.lesson_title, 'article', seed.notes, seed.lesson_order, seed.duration_minutes
FROM (VALUES
  ('html-foundations-beginners', 1, 1, 'Create a complete HTML document',
   'HTML describes page structure. Create index.html with <!doctype html>, an html element with lang="en", a head with charset and title, and a body for visible content. Add one clear h1 and a paragraph. Indent nested elements and close them in reverse order. Exercise: change the title and add two sections with headings.', 20),
  ('html-foundations-beginners', 1, 2, 'Headings, paragraphs, and lists',
   'Use headings to describe the content hierarchy, paragraphs for prose, and lists for related items. Do not choose a heading level just to make text larger. Nest elements only when the child belongs to its parent. Exercise: write a short learner biography with one h1, two h2 headings, a paragraph, and a list of three interests.', 20),
  ('html-foundations-beginners', 2, 1, 'Links and images that communicate',
   'Use anchors with meaningful href values and link text that makes sense out of context. Add images with descriptive alt text when they convey information; use empty alt text for decoration. Relative links connect pages in the same project. Exercise: add a profile image and create a second page with a clear link in both directions.', 20),
  ('html-foundations-beginners', 2, 2, 'Project: a contact form and profile',
   'Build a profile page with header, main, and footer landmarks, useful links, and a contact form. Associate each label with an input using matching for and id values. Use an appropriate input type and make required fields clear. Check that the page remains understandable without CSS and that every form control has a label.', 30),
  ('html-practice-intermediate', 1, 1, 'Semantic landmarks and page structure',
   'Use header, nav, main, article, section, aside, and footer when their meaning fits. Keep one main landmark per page and use headings in a logical hierarchy. Semantic elements improve navigation for assistive technology and make code easier to understand. Exercise: replace generic containers in a sample page with appropriate landmarks.', 20),
  ('html-practice-intermediate', 1, 2, 'Accessible forms and data tables',
   'Use fieldset and legend to group related choices and associate a label with every control. Tables are for data with row and column relationships: include a caption and scope on header cells. Use native required and input type attributes for basic validation, but remember that the server must validate submissions too.', 25),
  ('html-practice-intermediate', 2, 1, 'Metadata, validation, and keyboard use',
   'Add a specific page title, character encoding, and viewport metadata in the head. Choose native controls that fit the data and use autocomplete where appropriate. Test form completion with only a keyboard and make errors understandable without relying on color. Browser validation helps usability but is not a security boundary.', 25),
  ('html-practice-intermediate', 2, 2, 'Project: an accessible event website',
   'Create an event home page, schedule, and registration form. Use semantic landmarks, clear navigation, meaningful link names, a structured schedule table, and labels for every field. Check heading order and complete the form using only a keyboard. Explain one accessibility decision you made and how you would test it with learners.', 30),

  ('css-foundations-beginners', 1, 1, 'Selectors and the cascade',
   'A CSS rule pairs a selector with declarations. Element selectors apply broadly; class selectors such as .course-card are reusable. When multiple rules match, the cascade considers origin, importance, specificity, and source order. Prefer clear class names and simple selectors instead of repeated !important overrides. Exercise: style a heading and one reusable card class.', 20),
  ('css-foundations-beginners', 1, 2, 'The box model and consistent spacing',
   'Elements contain content, padding, border, and margin. Set box-sizing: border-box so declared widths include padding and border. Margin creates outside space; padding creates space inside the border. Use a consistent spacing scale instead of arbitrary offsets. Exercise: build two equal-width cards with a gap and no negative margins.', 20),
  ('css-foundations-beginners', 2, 1, 'Color, type, and Flexbox',
   'Choose a small color palette and a readable type scale. Relative units such as rem respect user settings; line-height improves long text. Flexbox aligns children along a primary axis with gap, justify-content, and align-items. Check actual text contrast and keep important meaning available without color. Exercise: build and style a navigation bar.', 25),
  ('css-foundations-beginners', 2, 2, 'Project: a responsive course card',
   'Build a course card with image, category, heading, short description, and action. Use border-box sizing, consistent spacing, and Flexbox or Grid. Add a media query only when the content needs it. Test narrow and wide viewport widths and ensure text wraps without overlap or horizontal scrolling.', 30),
  ('responsive-css-intermediate', 1, 1, 'Mobile-first and fluid layouts',
   'Start with a usable narrow layout, then add breakpoints when the content needs more space. Use minmax, clamp, and fractional Grid units for fluid sizing. For example, repeat(auto-fit, minmax(15rem, 1fr)) makes cards wrap as space allows. Test between breakpoints, not only on named device presets.', 25),
  ('responsive-css-intermediate', 1, 2, 'Grid for page composition',
   'Grid handles layouts where both rows and columns matter. Define the page composition with tracks or named areas, then use Flexbox inside smaller components. Keep document source order meaningful for reading and keyboard navigation. Exercise: build a sidebar and content layout that becomes a single column on a narrow screen.', 25),
  ('responsive-css-intermediate', 2, 1, 'Design tokens and interaction states',
   'Custom properties store reusable decisions such as colors, spacing, and radii. Use names that describe purpose, such as --surface and --space-md. Interactive elements need a visible focus state; hover must not be the only way to discover information. Respect prefers-reduced-motion and maintain enough contrast in every state.', 25),
  ('responsive-css-intermediate', 2, 2, 'Project: a learning dashboard',
   'Build a dashboard with navigation, a progress summary, and course cards. Use Grid for page composition, custom properties for a small design system, and fluid sizing for headings. Verify narrow, medium, and wide widths; check keyboard focus and reduced-motion preferences. Document why each breakpoint is necessary.', 35),

  ('javascript-foundations-beginners', 1, 1, 'Values, variables, and decisions',
   'Use const for values that will not be reassigned and let only when reassignment is needed. JavaScript values include strings, numbers, booleans, null, and undefined. Use === for predictable equality. if and else choose a path based on a condition. Exercise: classify a quiz score as beginner, intermediate, or advanced and handle missing input.', 25),
  ('javascript-foundations-beginners', 1, 2, 'Loops and repeated work',
   'Loops repeat work while a condition is true or for each item in a collection. for...of is a clear choice when reading an array. Ensure while-loop conditions eventually become false. Exercise: total minutes in a list of lessons and print each lesson title. Try an empty list and a list with one item to check edge cases.', 25),
  ('javascript-foundations-beginners', 2, 1, 'Functions and useful return values',
   'Functions package behavior behind clear inputs and outputs. Parameters are local to the function; return sends a result to the caller. Keep each function focused and use descriptive names. Exercise: write a function that converts minutes into a readable hours-and-minutes label, then test zero, one minute, and multiple hours.', 25),
  ('javascript-foundations-beginners', 2, 2, 'Arrays, objects, and a quiz project',
   'Arrays store ordered collections; objects group named properties. Use map to transform items, filter to keep matches, and find to locate one item. Build a short quiz from question objects, check answers with a function, update the score, and show a useful result. Test correct answers, incorrect answers, and empty input.', 40),
  ('javascript-dom-apis-intermediate', 1, 1, 'Select and safely update the DOM',
   'Use querySelector for one matching element and querySelectorAll for collections. Update user-facing text with textContent and create elements with document.createElement. Avoid inserting untrusted strings with innerHTML. Exercise: update a progress label and render a list of course titles safely.', 25),
  ('javascript-dom-apis-intermediate', 1, 2, 'Events and accessible form feedback',
   'Attach listeners with addEventListener for clicks, input, and form submission. Prevent default form navigation only when JavaScript takes responsibility for submission. Trim values and show specific text errors beside the relevant field. Exercise: add a checklist item, mark it complete, and report form success in an accessible status message.', 25),
  ('javascript-dom-apis-intermediate', 2, 1, 'Async functions and fetch',
   'Network requests take time and may fail. async functions return promises and await pauses until a promise settles. Check response.ok because fetch does not reject for HTTP error status codes. Handle network failures separately from API errors and never place secret keys in frontend code. Exercise: request public JSON and show loading, results, empty, and error states.', 30),
  ('javascript-dom-apis-intermediate', 2, 2, 'Project: resilient course search',
   'Build a search interface that requests courses and renders results with textContent. Add loading, empty, and actionable error states. Use a short debounce to avoid a request for every keystroke, and keep the interface keyboard-accessible. Test slow responses, no matches, and a failed request.', 40)
) AS seed(course_slug, module_order, lesson_order, lesson_title, notes, duration_minutes)
JOIN courses c ON c.slug = seed.course_slug
JOIN course_modules m ON m.course_id = c.id AND m.sort_order = seed.module_order
ON CONFLICT DO NOTHING;

INSERT INTO course_roadmaps (slug, title, description)
VALUES
  ('frontend-foundations', 'Frontend Foundations', 'Progress from semantic HTML to responsive CSS and interactive JavaScript, with a beginner-to-intermediate course sequence.'),
  ('responsive-interface-builder', 'Responsive Interface Builder', 'Build accessible, responsive pages with semantic markup and modern CSS layout techniques.'),
  ('javascript-frontend-developer', 'JavaScript Frontend Developer', 'Move from core JavaScript concepts to interactive browser interfaces and real API data.')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO course_roadmap_courses (roadmap_id, course_id, sort_order)
SELECT roadmap.id, course.id, seed.sort_order
FROM (VALUES
  ('frontend-foundations', 'html-foundations-beginners', 1),
  ('frontend-foundations', 'css-foundations-beginners', 2),
  ('frontend-foundations', 'javascript-foundations-beginners', 3),
  ('frontend-foundations', 'html-practice-intermediate', 4),
  ('frontend-foundations', 'responsive-css-intermediate', 5),
  ('frontend-foundations', 'javascript-dom-apis-intermediate', 6),
  ('responsive-interface-builder', 'html-foundations-beginners', 1),
  ('responsive-interface-builder', 'css-foundations-beginners', 2),
  ('responsive-interface-builder', 'html-practice-intermediate', 3),
  ('responsive-interface-builder', 'responsive-css-intermediate', 4),
  ('javascript-frontend-developer', 'html-foundations-beginners', 1),
  ('javascript-frontend-developer', 'css-foundations-beginners', 2),
  ('javascript-frontend-developer', 'javascript-foundations-beginners', 3),
  ('javascript-frontend-developer', 'html-practice-intermediate', 4),
  ('javascript-frontend-developer', 'responsive-css-intermediate', 5),
  ('javascript-frontend-developer', 'javascript-dom-apis-intermediate', 6)
) AS seed(roadmap_slug, course_slug, sort_order)
JOIN course_roadmaps roadmap ON roadmap.slug = seed.roadmap_slug
JOIN courses course ON course.slug = seed.course_slug
ON CONFLICT DO NOTHING;
