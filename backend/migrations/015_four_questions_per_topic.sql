CREATE OR REPLACE FUNCTION generate_topic_quiz()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  topic_summary text;
  expected_output text;
  topic_practice text;
BEGIN
  IF jsonb_typeof(NEW.exercises) = 'array' THEN
    IF jsonb_array_length(NEW.exercises) = 4 THEN
      RETURN NEW;
    END IF;
  END IF;

  topic_summary := left(
    COALESCE(
      NULLIF(substring(COALESCE(NEW.notes, '') FROM '^([^.!?]+[.!?])'), ''),
      NULLIF(NEW.notes, ''),
      NEW.title
    ),
    180
  );
  expected_output := left(
    COALESCE(NULLIF(NEW.example_output, ''), 'the result described in the lesson notes'),
    180
  );
  topic_practice := CASE NEW.example_language
    WHEN 'html' THEN 'Use semantic elements, meaningful labels, and valid document structure.'
    WHEN 'css' THEN 'Check responsive layouts, readable contrast, and visible keyboard focus.'
    WHEN 'javascript' THEN 'Use clear state, validate inputs, and handle errors without unsafe DOM insertion.'
    WHEN 'react' THEN 'Use component state for changing UI and keep props immutable.'
    WHEN 'vue' THEN 'Use reactive state and component events instead of directly mutating the DOM.'
    WHEN 'typescript' THEN 'Validate data at runtime; TypeScript types alone do not validate network input.'
    WHEN 'sql' THEN 'Use parameterized queries and verify the result against the intended rows.'
    WHEN 'java' THEN 'Validate inputs, handle expected errors, and keep application responsibilities separate.'
    WHEN 'python' THEN 'Validate inputs, use clear functions, and handle expected exceptions.'
    WHEN 'nodejs' THEN 'Validate requests, parameterize database values, and handle asynchronous errors.'
    WHEN 'c' THEN 'Check bounds and allocation results, and make memory ownership explicit.'
    WHEN 'cpp' THEN 'Prefer standard containers and RAII to manage resource lifetimes safely.'
    ELSE 'Follow the lesson guidance, check assumptions, and verify the result.'
  END;

  NEW.exercises := jsonb_build_array(
    jsonb_build_object(
      'prompt', 'Which statement best summarizes "' || NEW.title || '"?',
      'options', jsonb_build_array(
        topic_summary,
        'This topic is unrelated to the example and has no practical use.',
        'This topic means skipping validation and assuming every input is correct.',
        'This topic replaces the need to test the result or handle errors.'
      ),
      'correct_index', 0,
      'explanation', 'The lesson introduces this idea: ' || topic_summary
    ),
    jsonb_build_object(
      'prompt', 'What result is expected from the example in "' || NEW.title || '"?',
      'options', jsonb_build_array(
        'The example always fails before producing a result.',
        expected_output,
        'The example skips its intended behavior.',
        'The example changes unrelated data instead.'
      ),
      'correct_index', 1,
      'explanation', 'The lesson example is intended to demonstrate: ' || expected_output
    ),
    jsonb_build_object(
      'prompt', 'Which practice should you use while applying "' || NEW.title || '"?',
      'options', jsonb_build_array(
        'Ignore invalid inputs because examples never fail.',
        'Put passwords and private keys directly in client-side code.',
        topic_practice,
        'Remove checks and error handling to make the code shorter.'
      ),
      'correct_index', 2,
      'explanation', topic_practice
    ),
    jsonb_build_object(
      'prompt', 'Which exercise best checks your understanding of "' || NEW.title || '"?',
      'options', jsonb_build_array(
        'Skip the example and mark the topic complete without reviewing it.',
        'Copy the example unchanged without predicting what it does.',
        'Ignore a different result instead of investigating it.',
        'Change one small part, predict the result, then verify it in the appropriate tool.'
      ),
      'correct_index', 3,
      'explanation', 'A small experiment and a checked result show whether you understand the topic.'
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lessons_generate_topic_quiz ON lessons;
CREATE TRIGGER lessons_generate_topic_quiz
BEFORE INSERT OR UPDATE OF title, notes, example_code, example_output, example_language
ON lessons
FOR EACH ROW
EXECUTE FUNCTION generate_topic_quiz();

UPDATE lessons
SET title = title
WHERE CASE
  WHEN jsonb_typeof(exercises) = 'array' THEN jsonb_array_length(exercises) <> 4
  ELSE true
END;
