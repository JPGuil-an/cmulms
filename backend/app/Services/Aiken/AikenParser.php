<?php

namespace App\Services\Aiken;

/**
 * Parses Moodle "Aiken" format:
 *
 *   What does SQL stand for?
 *   A. Structured Query Language
 *   B. Simple Question Language
 *   ANSWER: A
 *
 * Rules (SPEC §4.1): a blank line (or an ANSWER line) ends a question; 2 to 10 options lettered
 * A, B, C... in order with "." or ")"; the ANSWER letter must match an option. A question may span
 * several lines before its first option. UTF-8 (with or without BOM), Windows-1252, CRLF, CR and LF
 * input are accepted. Every problem is reported with its 1-based line number; callers must save
 * nothing when the error list is not empty.
 */
class AikenParser
{
    public const MIN_OPTIONS = 2;

    public const MAX_OPTIONS = 10;

    private const OPTION = '/^([A-Za-z])\s*[.)]\s*(.*)$/u';

    private const ANSWER = '/^ANSWER\s*:\s*(.*)$/iu';

    public function __construct(private int $maxQuestions = 500) {}

    /**
     * @return array{questions: list<array{line: int, type: string, body: string, options: list<array{body: string, is_correct: bool}>}>,
     *               errors: list<array{line: int, message: string}>}
     */
    public function parse(string $text): array
    {
        $lines = explode("\n", $this->normalise($text));
        $questions = [];
        $errors = [];
        $block = null; // ['start' => int, 'stem' => string[], 'options' => [[letter, body, line]], 'answer' => ?[letter, line]]

        $finish = function () use (&$block, &$questions, &$errors) {
            if ($block === null) {
                return;
            }
            [$q, $errs] = $this->build($block);
            array_push($errors, ...$errs);
            if ($q && ! $errs) {
                $questions[] = $q;
            }
            $block = null;
        };

        foreach ($lines as $i => $raw) {
            $n = $i + 1;
            $line = trim($raw);

            if ($line === '') {
                $finish();

                continue;
            }

            if ($block === null) {
                if (preg_match(self::ANSWER, $line)) {
                    $errors[] = ['line' => $n, 'message' => 'ANSWER line without a question above it.'];

                    continue;
                }
                $block = ['start' => $n, 'stem' => [], 'options' => [], 'answer' => null];
            }

            if (preg_match(self::ANSWER, $line, $m)) {
                $block['answer'] = [strtoupper(trim($m[1])), $n];
                $finish(); // an ANSWER line always ends the question, even without a blank line

                continue;
            }

            if (preg_match(self::OPTION, $line, $m) && ($block['options'] || $block['stem'])) {
                // "A." only counts as an option once the question text has started.
                $block['options'][] = [strtoupper($m[1]), trim($m[2]), $n];

                continue;
            }

            if ($block['options']) {
                $errors[] = ['line' => $n, 'message' => 'Unexpected text after the options. Each option must start with a letter and a period, e.g. "C. Text".'];
                $block['broken'] = true;

                continue;
            }

            $block['stem'][] = $line;
        }
        $finish();

        if (! $questions && ! $errors) {
            $errors[] = ['line' => 1, 'message' => 'The file contains no questions.'];
        }
        if (count($questions) > $this->maxQuestions) {
            $errors[] = ['line' => 1, 'message' => 'Too many questions ('.count($questions)."). The limit is {$this->maxQuestions} per import."];
        }

        usort($errors, fn ($a, $b) => $a['line'] <=> $b['line']);

        return ['questions' => $questions, 'errors' => $errors];
    }

    private function build(array $b): array
    {
        $errors = [];
        $start = $b['start'];
        $body = trim(implode("\n", $b['stem']));
        $options = $b['options'];

        if (count($options) < self::MIN_OPTIONS) {
            $errors[] = ['line' => $start, 'message' => 'A question needs at least '.self::MIN_OPTIONS.' options (found '.count($options).').'];
        }
        if (count($options) > self::MAX_OPTIONS) {
            $errors[] = ['line' => $options[self::MAX_OPTIONS][2], 'message' => 'A question can have at most '.self::MAX_OPTIONS.' options.'];
        }
        foreach ($options as $k => [$letter, $text, $line]) {
            $expected = chr(ord('A') + $k);
            if ($letter !== $expected) {
                $errors[] = ['line' => $line, 'message' => "Expected option {$expected}, found {$letter}."];
            }
            if ($text === '') {
                $errors[] = ['line' => $line, 'message' => "Option {$letter} is empty."];
            }
        }

        if (! $b['answer']) {
            $last = $options ? end($options)[2] : $start;
            $errors[] = ['line' => $last, 'message' => 'Missing "ANSWER:" line for the question starting on line '.$start.'.'];
        } else {
            [$letter, $line] = $b['answer'];
            $letters = array_map(fn ($o) => $o[0], $options);
            if (! preg_match('/^[A-Z]$/', $letter)) {
                $errors[] = ['line' => $line, 'message' => 'ANSWER must be a single letter, e.g. "ANSWER: B".'];
            } elseif (! in_array($letter, $letters, true)) {
                $errors[] = ['line' => $line, 'message' => "ANSWER {$letter} does not match any option (".($letters ? implode(', ', $letters) : 'none').').'];
            }
        }

        if ($errors || ! empty($b['broken'])) {
            return [null, $errors];
        }

        $answer = $b['answer'][0];
        $isTf = count($options) === 2
            && strcasecmp($options[0][1], 'True') === 0 && strcasecmp($options[1][1], 'False') === 0;

        return [[
            'line' => $start,
            'type' => $isTf ? 'true_false' : 'single',
            'body' => $body,
            'options' => array_map(fn ($o) => ['body' => $o[1], 'is_correct' => $o[0] === $answer], $options),
        ], []];
    }

    private function normalise(string $text): string
    {
        if (str_starts_with($text, "\xEF\xBB\xBF")) {
            $text = substr($text, 3);
        }
        if (! mb_check_encoding($text, 'UTF-8')) {
            $text = mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
        }

        return str_replace(["\r\n", "\r"], "\n", $text);
    }
}
