ALTER TABLE lessons
  ADD COLUMN IF NOT EXISTS example_language text NOT NULL DEFAULT 'html',
  ADD COLUMN IF NOT EXISTS example_code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS example_output text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS exercises jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE lesson_progress
  ADD COLUMN IF NOT EXISTS exercises_passed boolean NOT NULL DEFAULT false;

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
    'options', jsonb_build_array('Run the example, change one thing, and check the result', 'Copy it without reading it', 'Ignore any errors'),
    'correct_index', 0,
    'explanation', 'Experimenting with a small change helps you understand what the code does.'
  )
)
WHERE lesson.exercises = '[]'::jsonb;

UPDATE lessons lesson
SET example_language = CASE
      WHEN course.slug LIKE 'html-%' THEN 'html'
      WHEN course.slug LIKE '%css-%' OR course.slug LIKE 'responsive-css-%' THEN 'css'
      WHEN course.slug LIKE 'javascript-%' THEN 'javascript'
      ELSE lesson.example_language
    END,
    example_code = CASE
      WHEN course.slug LIKE 'html-%' THEN
        '<main>' || chr(10) || '  <h1>' || lesson.title || '</h1>' || chr(10) || '  <p>Practice semantic HTML.</p>' || chr(10) || '</main>'
      WHEN course.slug LIKE '%css-%' OR course.slug LIKE 'responsive-css-%' THEN
        '.lesson {' || chr(10) || '  max-width: 42rem;' || chr(10) || '  margin: 0 auto;' || chr(10) || '  padding: 1.5rem;' || chr(10) || '  color: #24213a;' || chr(10) || '}'
      WHEN course.slug LIKE 'javascript-%' THEN
        'const topic = "' || replace(lesson.title, '"', '\"') || '";' || chr(10) ||
        'const message = `Today I am learning ${topic}.`;' || chr(10) ||
        'console.log(message);'
      ELSE lesson.example_code
    END,
    example_output = CASE
      WHEN course.slug LIKE 'html-%' THEN 'A page section with a heading and a paragraph.'
      WHEN course.slug LIKE '%css-%' OR course.slug LIKE 'responsive-css-%' THEN 'A centered lesson panel with spacing and readable text.'
      WHEN course.slug LIKE 'javascript-%' THEN 'Today I am learning ' || lesson.title || '.'
      ELSE lesson.example_output
    END
FROM course_modules module
JOIN courses course ON course.id = module.course_id
WHERE module.id = lesson.module_id
  AND lesson.example_code = '';

INSERT INTO users (email, password_hash)
VALUES ('course-team@skillshare.invalid', '!managed-course-publisher-no-login!')
ON CONFLICT (email) DO NOTHING;

INSERT INTO profiles (user_id, username, full_name, role)
SELECT id, 'skillshare_courses', 'SkillShare Course Team', 'creator'
FROM users
WHERE email = 'course-team@skillshare.invalid'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO courses (creator_id, title, slug, description, category, level, status, estimated_minutes, is_free, price_cents)
SELECT publisher.id, seed.title, seed.slug, seed.description, seed.category, seed.level,
       'published', seed.estimated_minutes, true, 0
FROM users publisher
CROSS JOIN (VALUES
  ('Java Foundations: Your First Programs', 'java-foundations-beginners', 'Programming', 'beginner', 120,
   'Learn Java syntax, variables, types, operators, decisions, loops, and methods. Every topic includes a runnable-looking example and quick knowledge checks.'),
  ('Java in Practice: Classes and Collections', 'java-practice-intermediate', 'Programming', 'intermediate', 140,
   'Build on Java fundamentals with classes, objects, encapsulation, inheritance, exceptions, and collections.'),
  ('Python Foundations: Learn to Code', 'python-foundations-beginners', 'Programming', 'beginner', 120,
   'Start with Python syntax, variables, strings, numbers, conditions, loops, lists, and functions through practical examples.'),
  ('Python in Practice: Data and Modules', 'python-practice-intermediate', 'Programming', 'intermediate', 140,
   'Explore dictionaries, comprehensions, modules, files, exceptions, and classes with small applied examples.'),
  ('SQL Foundations: Query Your First Database', 'sql-foundations-beginners', 'Databases', 'beginner', 120,
   'Learn tables, SELECT, filtering, sorting, inserting, and updating records using a sample learners database.'),
  ('SQL in Practice: Joins and Analysis', 'sql-practice-intermediate', 'Databases', 'intermediate', 140,
   'Combine tables with joins, summarize data with aggregates, group results, and use subqueries safely.')
) AS seed(title, slug, category, level, estimated_minutes, description)
WHERE publisher.email = 'course-team@skillshare.invalid'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO course_modules (course_id, title, sort_order)
SELECT course.id, seed.title, seed.sort_order
FROM (VALUES
  ('java-foundations-beginners', 'Java Home and first steps', 1),
  ('java-foundations-beginners', 'Variables and decisions', 2),
  ('java-foundations-beginners', 'Loops and methods', 3),
  ('java-practice-intermediate', 'Methods, arrays, and classes', 1),
  ('java-practice-intermediate', 'Object-oriented Java', 2),
  ('java-practice-intermediate', 'Exceptions and collections', 3),
  ('python-foundations-beginners', 'Python Home and basics', 1),
  ('python-foundations-beginners', 'Types and decisions', 2),
  ('python-foundations-beginners', 'Loops, lists, and functions', 3),
  ('python-practice-intermediate', 'Dictionaries and comprehensions', 1),
  ('python-practice-intermediate', 'Files and exceptions', 2),
  ('python-practice-intermediate', 'Modules, classes, and project', 3),
  ('sql-foundations-beginners', 'SQL Home and SELECT', 1),
  ('sql-foundations-beginners', 'Filtering and sorting', 2),
  ('sql-foundations-beginners', 'Changing table data', 3),
  ('sql-practice-intermediate', 'Combining tables', 1),
  ('sql-practice-intermediate', 'Grouping and summary queries', 2),
  ('sql-practice-intermediate', 'Subqueries and project', 3)
) AS seed(course_slug, title, sort_order)
JOIN courses course ON course.slug = seed.course_slug
WHERE NOT EXISTS (
  SELECT 1 FROM course_modules existing
  WHERE existing.course_id = course.id AND existing.sort_order = seed.sort_order
);

INSERT INTO lessons (module_id, title, content_type, notes, duration_minutes, sort_order, example_language, example_code, example_output)
SELECT module.id, seed.lesson_title, 'article', seed.notes, 15, seed.lesson_order,
       seed.example_language, seed.example_code, seed.example_output
FROM (VALUES
  ('java-foundations-beginners', 1, 1, 'Java Home', 'Java is a general-purpose programming language that runs on a Java Virtual Machine (JVM). A Java source file ends in .java and a class name must match its public class. In this course, read each example and notice the relationship between the source code and its output.', 'java', 'public class Main {
  public static void main(String[] args) {
    System.out.println("Hello, SkillShare!");
  }
}', 'Hello, SkillShare!'),
  ('java-foundations-beginners', 1, 2, 'Java Introduction and editors', 'A Java program starts in the main method. You can write Java in an IDE or a text editor with a JDK installed. The JDK includes tools to compile and run programs. The code preview shows the expected console output; this browser does not execute Java bytecode.', 'java', 'public class Main {
  public static void main(String[] args) {
    System.out.println("Java is ready");
  }
}', 'Java is ready'),
  ('java-foundations-beginners', 2, 1, 'Java variables and data types', 'Declare a variable with a type, a name, and a value. int stores whole numbers, double stores decimal numbers, boolean stores true or false, and String stores text. Use descriptive names and choose the narrowest type that represents the data you need.', 'java', 'public class Main {
  public static void main(String[] args) {
    String learner = "Rayan";
    int lessons = 3;
    System.out.println(learner + " completed " + lessons + " lessons.");
  }
}', 'Rayan completed 3 lessons.'),
  ('java-foundations-beginners', 2, 2, 'Java operators and conditions', 'Arithmetic operators calculate values. Comparison operators produce booleans. Use if and else to choose behavior based on a condition, and use braces to keep each branch clear. Exercise: change the score and predict which message will be printed.', 'java', 'public class Main {
  public static void main(String[] args) {
    int score = 72;
    if (score >= 60) {
      System.out.println("Course passed");
    } else {
      System.out.println("Keep practicing");
    }
  }
}', 'Course passed'),
  ('java-foundations-beginners', 3, 1, 'Java loops', 'A for loop is useful when the number of repetitions is known. A while loop repeats as long as its condition remains true. Change the loop condition carefully so it eventually stops. Exercise: adjust the loop to print numbers from one through five.', 'java', 'public class Main {
  public static void main(String[] args) {
    for (int step = 1; step <= 3; step++) {
      System.out.println("Step " + step);
    }
  }
}', 'Step 1
Step 2
Step 3'),
  ('java-foundations-beginners', 3, 2, 'Java methods and practice', 'A method gives a name to reusable behavior. Parameters pass values in and a return value sends a result back. Keep methods focused and give parameters useful types and names. Practice by changing the greeting parameter and calling the method more than once.', 'java', 'public class Main {
  static String greet(String name) {
    return "Welcome, " + name;
  }
  public static void main(String[] args) {
    System.out.println(greet("Learner"));
  }
}', 'Welcome, Learner'),

  ('java-practice-intermediate', 1, 1, 'Java arrays and methods', 'An array stores a fixed-size sequence of values of one type. Its first index is zero. Use a loop to process each value and avoid accessing an index outside the array bounds. A method can accept an array and compute a result from it.', 'java', 'public class Main {
  public static void main(String[] args) {
    int[] scores = {80, 90, 75};
    int total = 0;
    for (int score : scores) total += score;
    System.out.println(total / scores.length);
  }
}', '81'),
  ('java-practice-intermediate', 1, 2, 'Java classes and objects', 'A class defines a type; an object is an instance of that type. Constructors initialize new objects. Keep fields private when callers should use methods rather than directly changing internal state. Exercise: create another learner and print its name.', 'java', 'class Learner {
  String name;
  Learner(String name) { this.name = name; }
}
public class Main {
  public static void main(String[] args) {
    Learner learner = new Learner("Amina");
    System.out.println(learner.name);
  }
}', 'Amina'),
  ('java-practice-intermediate', 2, 1, 'Encapsulation and inheritance', 'Encapsulation protects an object’s state behind a small public interface. Inheritance models a genuine “is a” relationship; composition is often simpler when behavior is merely reused. Use @Override to make intended method overrides explicit and let the compiler check them.', 'java', 'class Animal {
  String speak() { return "sound"; }
}
class Dog extends Animal {
  @Override String speak() { return "woof"; }
}
public class Main {
  public static void main(String[] args) {
    System.out.println(new Dog().speak());
  }
}', 'woof'),
  ('java-practice-intermediate', 2, 2, 'Java interfaces and polymorphism', 'An interface describes behavior that multiple classes can provide. Code that depends on the interface can work with different implementations. This reduces coupling and makes components easier to test. Exercise: add another class that implements the same method.', 'java', 'interface Printable { String print(); }
class Note implements Printable {
  public String print() { return "Study notes"; }
}
public class Main {
  public static void main(String[] args) {
    Printable item = new Note();
    System.out.println(item.print());
  }
}', 'Study notes'),
  ('java-practice-intermediate', 3, 1, 'Exceptions and safe input', 'Exceptions represent exceptional conditions. Catch only errors you can handle and provide a useful recovery path. Use try-with-resources for closeable resources. Do not silently catch every exception, because doing so hides failures from both users and developers.', 'java', 'public class Main {
  public static void main(String[] args) {
    try {
      int number = Integer.parseInt("42");
      System.out.println(number);
    } catch (NumberFormatException error) {
      System.out.println("Enter a whole number");
    }
  }
}', '42'),
  ('java-practice-intermediate', 3, 2, 'Collections and project', 'Collections such as List and Map grow and shrink as needed. Choose a collection based on how you access data: lists preserve order, sets keep unique values, and maps associate keys with values. Practice: store course titles in a list and print each title.', 'java', 'import java.util.List;
public class Main {
  public static void main(String[] args) {
    List<String> topics = List.of("Classes", "Collections");
    topics.forEach(System.out::println);
  }
}', 'Classes
Collections'),

  ('python-foundations-beginners', 1, 1, 'Python Home and introduction', 'Python is a readable, general-purpose language. Python programs are commonly saved with a .py extension. Indentation defines code blocks, so use consistent spaces. This browser preview shows the expected output; it does not execute arbitrary Python code.', 'python', 'print("Hello, SkillShare!")', 'Hello, SkillShare!'),
  ('python-foundations-beginners', 1, 2, 'Python editors and first program', 'You can write Python in a code editor or IDE with Python installed. A program runs from top to bottom unless control flow changes that order. Use print to display a value while learning and use clear names for your files and variables.', 'python', 'course = "Python Foundations"
print("Welcome to " + course)', 'Welcome to Python Foundations'),
  ('python-foundations-beginners', 2, 1, 'Python variables and data types', 'Python variables refer to values and do not require a separate type declaration. Common types include int, float, str, and bool. Use type(value) to inspect a value while learning. Convert user input explicitly when you need a number.', 'python', 'learner = "Amina"
lessons = 3
print(f"{learner} completed {lessons} lessons.")', 'Amina completed 3 lessons.'),
  ('python-foundations-beginners', 2, 2, 'Python operators and if statements', 'Comparison operators such as ==, <, and >= produce booleans. Use if, elif, and else to choose a path. A colon starts a block, and indentation marks the statements in that block. Exercise: change score and observe which branch runs.', 'python', 'score = 72
if score >= 60:
    print("Course passed")
else:
    print("Keep practicing")', 'Course passed'),
  ('python-foundations-beginners', 3, 1, 'Python loops and lists', 'for loops iterate over values in a collection. Lists store ordered values and can be changed after creation. Use range when you need a sequence of numbers. Exercise: add another topic to the list and print each one.', 'python', 'topics = ["HTML", "CSS", "Python"]
for topic in topics:
    print(topic)', 'HTML
CSS
Python'),
  ('python-foundations-beginners', 3, 2, 'Python functions and practice', 'Define a function with def, choose clear parameter names, and return a value when the caller needs a result. Functions make repeated behavior easier to test and reuse. Practice by calling the function with a different name.', 'python', 'def greet(name):
    return f"Welcome, {name}"

print(greet("Learner"))', 'Welcome, Learner'),

  ('python-practice-intermediate', 1, 1, 'Python dictionaries', 'Dictionaries store key-value pairs and are useful for records or lookups. Keys are unique. Use get when a key may be missing, or check membership with in. Exercise: add a new course category and retrieve its value.', 'python', 'course = {"title": "Python", "level": "beginner"}
print(course.get("title"))', 'Python'),
  ('python-practice-intermediate', 1, 2, 'List comprehensions', 'A list comprehension creates a new list from an iterable with an optional condition. Keep it readable; use a regular loop when the expression becomes difficult to understand. Exercise: change the condition to select a different set of values.', 'python', 'minutes = [10, 25, 30, 45]
long_lessons = [minute for minute in minutes if minute >= 30]
print(long_lessons)', '[30, 45]'),
  ('python-practice-intermediate', 2, 1, 'Python modules and imports', 'A module is a Python file that can provide names to another file. Import only the functions you need and avoid naming your file after a standard-library module. Organize related functionality into modules with clear responsibilities.', 'python', 'from math import ceil

hours = ceil(95 / 60)
print(hours)', '2'),
  ('python-practice-intermediate', 2, 2, 'Files and exception handling', 'Use with open(...) so files close reliably. Handle expected exceptions specifically and tell the user what they can do next. Never hide a programming error with a blanket except. Exercise: imagine the file is missing and write a helpful recovery message.', 'python', 'try:
    number = int("42")
    print(number)
except ValueError:
    print("Enter a whole number")', '42'),
  ('python-practice-intermediate', 3, 1, 'Python classes and objects', 'Classes group related data and behavior. __init__ initializes an instance and self refers to that instance. Prefer small classes with clear responsibilities; a dictionary or function may be simpler for very small tasks.', 'python', 'class Learner:
    def __init__(self, name):
        self.name = name

learner = Learner("Amina")
print(learner.name)', 'Amina'),
  ('python-practice-intermediate', 3, 2, 'Project: a course progress tracker', 'Combine a dictionary of learner records, a function that calculates completion, and a loop that prints a clear summary. Validate inputs and handle a missing course without crashing. This project practices data structures and functions without needing external packages.', 'python', 'progress = {"HTML": 4, "CSS": 2}
for course, completed in progress.items():
    print(f"{course}: {completed} lessons completed")', 'HTML: 4 lessons completed
CSS: 2 lessons completed'),

  ('sql-foundations-beginners', 1, 1, 'SQL Home and introduction', 'SQL is used to ask questions of relational databases. A table stores rows with named columns. This tutorial uses a sample courses table and shows the result you should expect; it does not change your project database.', 'sql', 'SELECT title, level
FROM courses;', 'title | level
HTML Foundations | beginner
CSS Foundations | beginner'),
  ('sql-foundations-beginners', 1, 2, 'SQL SELECT and column names', 'SELECT chooses columns and FROM names the table. Use explicit column names to make a query clear; SELECT * is useful for exploration but less suitable for stable application code. SQL keywords are conventionally written in uppercase for readability.', 'sql', 'SELECT title
FROM courses;', 'title
HTML Foundations
CSS Foundations'),
  ('sql-foundations-beginners', 2, 1, 'SQL WHERE and comparisons', 'WHERE filters rows before they are returned. Use comparison operators and combine conditions with AND or OR. In application code, pass user input as parameters rather than concatenating it into SQL text.', 'sql', 'SELECT title
FROM courses
WHERE level = ''beginner'';', 'title
HTML Foundations
CSS Foundations'),
  ('sql-foundations-beginners', 2, 2, 'SQL ORDER BY and LIMIT', 'ORDER BY sorts the result. Add a tie-breaker column when stable ordering matters. LIMIT caps the number of rows returned. Exercise: sort courses by title and show only the first result.', 'sql', 'SELECT title
FROM courses
ORDER BY title
LIMIT 2;', 'title
CSS Foundations
HTML Foundations'),
  ('sql-foundations-beginners', 3, 1, 'SQL INSERT rows safely', 'INSERT INTO adds rows to a table. Name the columns and supply values in the same order. Prefer parameterized statements in an application and check database constraints. This lesson displays example SQL only and does not execute changes against your account.', 'sql', 'INSERT INTO courses (title, level)
VALUES (''JavaScript Basics'', ''beginner'');', '1 row inserted (example result)'),
  ('sql-foundations-beginners', 3, 2, 'SQL UPDATE and DELETE carefully', 'UPDATE changes matching rows and DELETE removes them. Always inspect the WHERE clause and preview matching rows with SELECT before changing data. A statement without a WHERE clause may affect every row. The displayed example is not executed against your project database.', 'sql', 'UPDATE courses
SET level = ''intermediate''
WHERE title = ''HTML Foundations'';', '1 row updated (example result)'),

  ('sql-practice-intermediate', 1, 1, 'SQL INNER JOIN', 'JOIN combines related rows from two tables. INNER JOIN returns rows that match the join condition. Use qualified column names when both tables have a column with the same name. Exercise: join enrollments to courses on course_id.', 'sql', 'SELECT courses.title, enrollments.progress_percent
FROM enrollments
INNER JOIN courses ON courses.id = enrollments.course_id;', 'title | progress_percent
HTML Foundations | 50'),
  ('sql-practice-intermediate', 1, 2, 'LEFT JOIN and missing rows', 'LEFT JOIN keeps every row from the left table and fills right-side columns with NULL when there is no match. It is useful for finding records without related activity. Check where filters belong because filtering the right table in WHERE can remove unmatched rows.', 'sql', 'SELECT courses.title, enrollments.user_id
FROM courses
LEFT JOIN enrollments ON enrollments.course_id = courses.id;', 'title | user_id
HTML Foundations | 2b8a...'),
  ('sql-practice-intermediate', 2, 1, 'COUNT and aggregate functions', 'Aggregate functions summarize multiple rows. COUNT counts values or rows; SUM, AVG, MIN, and MAX calculate summaries. COUNT(column) skips NULL while COUNT(*) counts rows. Exercise: calculate the average progress from the sample enrollment data.', 'sql', 'SELECT COUNT(*) AS learners,
       AVG(progress_percent) AS average_progress
FROM enrollments;', 'learners | average_progress
2 | 62.5'),
  ('sql-practice-intermediate', 2, 2, 'GROUP BY and HAVING', 'GROUP BY creates one result per group. Every selected expression must be grouped or aggregated. HAVING filters groups after aggregation, while WHERE filters input rows before grouping. Exercise: count enrollments per course and show courses with at least two.', 'sql', 'SELECT course_id, COUNT(*) AS learner_count
FROM enrollments
GROUP BY course_id
HAVING COUNT(*) >= 2;', 'course_id | learner_count
course-1 | 2'),
  ('sql-practice-intermediate', 3, 1, 'Subqueries and EXISTS', 'A subquery is a query nested inside another query. EXISTS checks whether a related row exists and often expresses relationship tests clearly. Correlate the subquery using the relevant key and use parameters for values supplied by users.', 'sql', 'SELECT title
FROM courses c
WHERE EXISTS (
  SELECT 1 FROM enrollments e
  WHERE e.course_id = c.id
);', 'title
HTML Foundations'),
  ('sql-practice-intermediate', 3, 2, 'Project: analyze learner progress', 'Combine SELECT, JOIN, GROUP BY, and aggregate functions to summarize learning progress by course. Choose meaningful aliases, sort the final results, and test the query when courses have no learners. Use read-only SELECT statements while practicing against sample data.', 'sql', 'SELECT c.title, COUNT(e.user_id) AS learners,
       COALESCE(AVG(e.progress_percent), 0) AS average_progress
FROM courses c
LEFT JOIN enrollments e ON e.course_id = c.id
GROUP BY c.title
ORDER BY c.title;', 'title | learners | average_progress
CSS Foundations | 0 | 0
HTML Foundations | 2 | 62.5')
) AS seed(course_slug, module_order, lesson_order, lesson_title, notes, example_language, example_code, example_output)
JOIN courses course ON course.slug = seed.course_slug
JOIN course_modules module ON module.course_id = course.id AND module.sort_order = seed.module_order
WHERE NOT EXISTS (
  SELECT 1 FROM lessons existing
  WHERE existing.module_id = module.id AND existing.sort_order = seed.lesson_order
);

INSERT INTO lessons (module_id, title, content_type, notes, duration_minutes, sort_order, example_language, example_code, example_output)
SELECT module.id, seed.lesson_title, 'article', seed.notes, 15, seed.lesson_order,
       seed.example_language, seed.example_code, seed.example_output
FROM (VALUES
  ('html-foundations-beginners', 1, 3, 'HTML Editors', 'You can create HTML with any plain-text editor. Save the file with an .html extension, use a browser to open it, and refresh after saving changes. A code editor can help with indentation and matching tags, but understanding the markup matters more than the tool.', 'html', '<!doctype html>
<html lang="en">
  <head><title>My first page</title></head>
  <body><h1>Hello, web!</h1></body>
</html>', 'A page with the heading “Hello, web!”'),
  ('html-foundations-beginners', 1, 4, 'HTML Basic Examples', 'An HTML element usually has an opening tag, content, and a closing tag. Elements combine to describe a complete document. Try editing the heading and paragraph, save the file, and refresh the browser to see the change.', 'html', '<!doctype html>
<html lang="en">
  <body>
    <h1>My first heading</h1>
    <p>My first paragraph.</p>
  </body>
</html>', 'My first heading
My first paragraph.'),
  ('html-foundations-beginners', 2, 3, 'HTML Elements', 'Elements may contain text or other elements. Nest them in a logical order and close each element correctly. Some elements, such as img and br, do not wrap content. Use semantic elements when they describe a page region, rather than choosing an element only for its default appearance.', 'html', '<main>
  <h1>About me</h1>
  <p>I am learning <strong>HTML</strong>.</p>
</main>', 'A heading and paragraph with the word HTML emphasized.'),
  ('html-foundations-beginners', 2, 4, 'HTML Attributes', 'Attributes provide additional information in an element’s start tag. Write attribute values in quotes. The href attribute gives a link destination; src and alt describe an image source and its text alternative. Use unique id values when labels or links need to refer to another element.', 'html', '<a href="https://example.com" title="Visit example">
  Visit the example site
</a>', 'A descriptive link to the example site.'),
  ('html-practice-intermediate', 1, 3, 'HTML Headings', 'HTML has six heading levels, from h1 to h6. Use them to show the structure of the page, not to pick a visual size. Keep headings in a logical order and avoid skipping levels without a structural reason.', 'html', '<h1>Course guide</h1>
<h2>Getting started</h2>
<h3>Choose a topic</h3>', 'Three headings with a clear outline.'),
  ('html-practice-intermediate', 1, 4, 'HTML Paragraphs and formatting', 'Paragraphs group prose. Use strong for importance and em for emphasis; do not rely on bold or italic appearance alone to communicate meaning. Whitespace in source code is mostly collapsed by the browser, so use elements to express structure.', 'html', '<p>Practice a little <strong>every day</strong>.</p>
<p>Build your skills <em>one lesson at a time</em>.</p>', 'Two readable paragraphs with emphasis.'),
  ('html-practice-intermediate', 2, 3, 'HTML Forms and labels', 'A form contains controls that collect input. Connect each label to a control using matching for and id values. Choose the correct input type and provide clear instructions. Browser validation helps the learner but the server must validate submitted data too.', 'html', '<form>
  <label for="email">Email address</label>
  <input id="email" name="email" type="email" required>
  <button type="submit">Join</button>
</form>', 'An email field with a programmatic label and submit button.'),
  ('html-practice-intermediate', 2, 4, 'HTML Semantic Elements', 'Semantic elements communicate meaning. Use header for introductory content, nav for navigation, main for the primary page content, article for a self-contained composition, and footer for supporting details. Landmarks improve page navigation for assistive technology.', 'html', '<header><h1>Learning journal</h1></header>
<main><article><h2>Today</h2><p>I practiced HTML.</p></article></main>
<footer>SkillShare</footer>', 'A page with header, main, article, and footer regions.'),
  ('css-foundations-beginners', 1, 3, 'CSS HOME and syntax', 'A CSS rule has a selector and a declaration block. Each declaration contains a property and a value. Link a separate stylesheet with a link element, then save and refresh the page. Prefer reusable class selectors for component styling.', 'css', 'h1 {
  color: #5143c4;
  font-size: 2rem;
}', 'The page heading appears larger and purple.'),
  ('css-foundations-beginners', 1, 4, 'CSS Selectors', 'Selectors target the elements that receive a style. Element selectors apply broadly, class selectors target elements with a class, and id selectors target a unique element. Prefer classes for reusable styling and keep selectors simple.', 'css', '.notice {
  padding: 1rem;
  border: 1px solid #6558d9;
  border-radius: 0.5rem;
}', 'A notice panel with spacing and a border.'),
  ('responsive-css-intermediate', 2, 3, 'CSS Responsive Media Queries', 'Media queries apply styles when conditions match, such as a minimum viewport width. Build a usable narrow layout first, then add columns when the content has room. Avoid choosing breakpoints only for specific device brands.', 'css', '.layout { display: grid; gap: 1rem; }
@media (min-width: 48rem) {
  .layout { grid-template-columns: 16rem 1fr; }
}', 'One column on small screens and a sidebar layout on wider screens.'),
  ('responsive-css-intermediate', 2, 4, 'CSS Accessibility and focus', 'Keyboard users need a clearly visible focus indicator. Do not remove outlines without a high-contrast replacement. Important information must not be available only on hover. Respect reduced-motion preferences when using transitions or animations.', 'css', 'button:focus-visible {
  outline: 3px solid #6558d9;
  outline-offset: 3px;
}', 'A visible outline appears when a button receives keyboard focus.'),
  ('javascript-foundations-beginners', 1, 3, 'JavaScript HOME and introduction', 'JavaScript adds behavior to web pages and also runs in server and other environments. In the browser, scripts can respond to events and update page content. Open the developer console to try small statements and read errors.', 'javascript', 'const message = "Hello, JavaScript!";
console.log(message);', 'Hello, JavaScript!'),
  ('javascript-foundations-beginners', 1, 4, 'JavaScript Statements and comments', 'A statement is an instruction the program evaluates. Use descriptive names, consistent formatting, and comments to explain why non-obvious code exists. Comments should add context rather than restate what the next line already says.', 'javascript', 'const lessons = 3;
// Show the learner progress.
console.log(`Completed ${lessons} lessons.`);', 'Completed 3 lessons.'),
  ('javascript-dom-apis-intermediate', 2, 3, 'JavaScript DOM events', 'The DOM represents a page as objects JavaScript can inspect and update. Add event handlers with addEventListener and update visible text using textContent. Avoid placing untrusted input into innerHTML. Exercise: change the button text after it is clicked.', 'javascript', 'const button = document.querySelector("button");
button?.addEventListener("click", () => {
  console.log("Button clicked");
});', 'Click the button to see “Button clicked” in the browser console.'),
  ('javascript-dom-apis-intermediate', 2, 4, 'JavaScript Output and debugging', 'Use the console to inspect values and understand errors. A syntax error prevents code from parsing; a runtime error occurs while it runs. Read the message and line number, then reduce the problem to a small example. Exercise: change the value and predict the output.', 'javascript', 'const price = 12;
const quantity = 3;
console.log(price * quantity);', '36')
) AS seed(course_slug, module_order, lesson_order, lesson_title, notes, example_language, example_code, example_output)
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
    'options', jsonb_build_array('Run the example, change one thing, and check the result', 'Copy it without reading it', 'Ignore any errors'),
    'correct_index', 0,
    'explanation', 'Experimenting with a small change helps you understand what the code does.'
  )
)
WHERE lesson.exercises = '[]'::jsonb;

INSERT INTO course_roadmaps (slug, title, description)
VALUES
  ('java-developer-foundations', 'Java Developer Foundations', 'Start with Java syntax and build toward object-oriented programs and collections.'),
  ('python-programming-path', 'Python Programming Path', 'Learn Python fundamentals and continue into data structures, files, and classes.'),
  ('sql-database-analyst', 'SQL Database Analyst', 'Move from simple queries to joins, summaries, and practical data analysis.')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO course_roadmap_courses (roadmap_id, course_id, sort_order)
SELECT roadmap.id, course.id, seed.sort_order
FROM (VALUES
  ('java-developer-foundations', 'java-foundations-beginners', 1),
  ('java-developer-foundations', 'java-practice-intermediate', 2),
  ('python-programming-path', 'python-foundations-beginners', 1),
  ('python-programming-path', 'python-practice-intermediate', 2),
  ('sql-database-analyst', 'sql-foundations-beginners', 1),
  ('sql-database-analyst', 'sql-practice-intermediate', 2)
) AS seed(roadmap_slug, course_slug, sort_order)
JOIN course_roadmaps roadmap ON roadmap.slug = seed.roadmap_slug
JOIN courses course ON course.slug = seed.course_slug
ON CONFLICT DO NOTHING;
