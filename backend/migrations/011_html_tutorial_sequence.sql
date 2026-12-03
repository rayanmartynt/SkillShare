UPDATE lessons lesson
SET title = seed.lesson_title,
    notes = seed.notes,
    example_language = 'html',
    example_code = seed.example_code,
    example_output = seed.example_output
FROM (VALUES
  (1, 1, 'HTML HOME',
   $n$HTML is the standard markup language for structuring web pages. This course starts with a small document and builds up to elements, attributes, headings, and text. HTML describes meaning and structure; CSS controls presentation and JavaScript adds behavior.$n$,
   $c$<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>My first page</title>
  </head>
  <body>
    <h1>Hello, web!</h1>
    <p>I am learning HTML.</p>
  </body>
</html>$c$,
   $o$A page with a heading and a paragraph.$o$),
  (1, 2, 'HTML Introduction',
   $n$An HTML document is a tree of nested elements. Most elements have an opening tag, content, and a closing tag. Put document metadata in head and visible content in body. Use indentation to make nesting easy to follow, and choose elements for their meaning rather than their default appearance.$n$,
   $c$<main>
  <h1>Welcome</h1>
  <p>This paragraph is inside the main content.</p>
</main>$c$,
   $o$A main region containing a heading and paragraph.$o$),
  (1, 3, 'HTML Editors',
   $n$Create HTML with any plain-text editor and save it with an .html extension. Open the file in a browser and refresh after saving changes. A code editor can help with indentation and matching tags, but understanding the markup matters more than the tool.$n$,
   $c$<!doctype html>
<html lang="en">
  <head><title>My first page</title></head>
  <body><h1>Hello, web!</h1></body>
</html>$c$,
   $o$A page with the heading Hello, web!$o$),
  (1, 4, 'HTML Basic Examples',
   $n$Start with a document declaration, a language attribute, a title in the head, and content in the body. An element usually has a start tag, content, and an end tag. Try changing the heading and paragraph, save the file, and refresh the browser.$n$,
   $c$<!doctype html>
<html lang="en">
  <body>
    <h1>My first heading</h1>
    <p>My first paragraph.</p>
  </body>
</html>$c$,
   $o$My first heading
My first paragraph.$o$),
  (2, 1, 'HTML Elements',
   $n$Elements may contain text or other elements. Nest them in a logical order and close each element correctly. Some elements, such as img and br, do not wrap content. Use semantic elements when they describe a page region instead of choosing an element only for its appearance.$n$,
   $c$<main>
  <h1>About me</h1>
  <p>I am learning <strong>HTML</strong>.</p>
</main>$c$,
   $o$A heading and paragraph with HTML emphasized.$o$),
  (2, 2, 'HTML Attributes',
   $n$Attributes add information to an element in its opening tag. Write values in quotes. The href attribute sets a link destination; src and alt describe an image source and its text alternative. Use unique id values when labels or links refer to another element.$n$,
   $c$<a href="https://example.com" title="Visit example">
  Visit the example site
</a>$c$,
   $o$A descriptive link to the example site.$o$),
  (2, 3, 'HTML Headings',
   $n$HTML has six heading levels, from h1 to h6. Use them to show the structure of the page, not to pick a visual size. Keep headings in a logical order and avoid skipping levels without a structural reason.$n$,
   $c$<h1>Course guide</h1>
<h2>Getting started</h2>
<h3>Choose a topic</h3>$c$,
   $o$Three headings with a clear outline.$o$),
  (2, 4, 'HTML Paragraphs and Formatting',
   $n$Paragraphs group prose. Use strong for importance and em for emphasis; do not rely on bold or italic appearance alone to communicate meaning. Whitespace in source code is mostly collapsed by the browser, so use elements to express structure.$n$,
   $c$<p>Practice a little <strong>every day</strong>.</p>
<p>Build your skills <em>one lesson at a time</em>.</p>$c$,
   $o$Two readable paragraphs with emphasis.$o$)
) AS seed(module_order, lesson_order, lesson_title, notes, example_code, example_output)
JOIN course_modules module ON module.sort_order = seed.module_order
JOIN courses course ON course.id = module.course_id AND course.slug = 'html-foundations-beginners'
WHERE lesson.module_id = module.id AND lesson.sort_order = seed.lesson_order;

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
FROM course_modules module
JOIN courses course ON course.id = module.course_id
WHERE lesson.module_id = module.id AND course.slug = 'html-foundations-beginners';
