<?php

use App\Services\Aiken\AikenParser;

function aiken(string $text): array
{
    return (new AikenParser(maxQuestions: 5))->parse($text);
}

$sample = <<<'TXT'
What does SQL stand for?
A. Structured Query Language
B. Simple Question Language
C. Standard Query Logic
D. Sequential Query Link
ANSWER: A

Which key uniquely identifies a row?
A) Foreign key
B) Primary key
ANSWER: B
TXT;

it('parses the spec sample, with "." and ")" option styles', function () use ($sample) {
    $r = aiken($sample);

    expect($r['errors'])->toBe([])->and($r['questions'])->toHaveCount(2);
    expect($r['questions'][0])->toMatchArray(['line' => 1, 'type' => 'single', 'body' => 'What does SQL stand for?']);
    expect(array_column($r['questions'][0]['options'], 'is_correct'))->toBe([true, false, false, false]);
    expect($r['questions'][1]['options'][1])->toBe(['body' => 'Primary key', 'is_correct' => true]);
    expect($r['questions'][1]['line'])->toBe(8);
});

it('accepts CRLF, lone CR, a UTF-8 BOM and Windows-1252 text', function () use ($sample) {
    expect(aiken(str_replace("\n", "\r\n", $sample))['questions'])->toHaveCount(2);
    expect(aiken(str_replace("\n", "\r", $sample))['questions'])->toHaveCount(2);
    expect(aiken("\xEF\xBB\xBF".$sample)['questions'][0]['body'])->toBe('What does SQL stand for?');

    $r = aiken("Caf\xE9 or tea?\nA. Caf\xE9\nB. Tea\nANSWER: A");
    expect($r['errors'])->toBe([])->and($r['questions'][0]['body'])->toBe('Café or tea?');
});

it('keeps UTF-8 text (Filipino, symbols) intact', function () {
    $r = aiken("Ano ang ibig sabihin ng “SQL”?\nA. Wika — para sa database\nB. Wala\nANSWER: A");
    expect($r['errors'])->toBe([])->and($r['questions'][0]['options'][0]['body'])->toBe('Wika — para sa database');
});

it('does not need blank lines between questions after an ANSWER line', function () {
    $r = aiken("Q1?\nA. x\nB. y\nANSWER: B\nQ2?\nA. x\nB. y\nANSWER: A\n\n\n");
    expect($r['errors'])->toBe([])->and($r['questions'])->toHaveCount(2)->and($r['questions'][1]['line'])->toBe(5);
});

it('joins a multi-line question text', function () {
    $r = aiken("Consider the table:\n  students(id, name)\nWhich column is the key?\nA. id\nB. name\nANSWER: A");
    expect($r['questions'][0]['body'])->toBe("Consider the table:\nstudents(id, name)\nWhich column is the key?");
});

it('tolerates a lowercase answer letter and extra spaces', function () {
    $r = aiken("Q?\na.  one\nb.two\nanswer :  b  ");
    expect($r['errors'])->toBe([])->and($r['questions'][0]['options'][1]['is_correct'])->toBeTrue();
});

it('detects true/false questions', function () {
    $r = aiken("The sky is blue.\nA. True\nB. False\nANSWER: A");
    expect($r['questions'][0]['type'])->toBe('true_false');
    expect(aiken("Pick\nA. True\nB. False\nC. Maybe\nANSWER: A")['questions'][0]['type'])->toBe('single');
});

it('reports a missing ANSWER line with its line number', function () {
    $r = aiken("Q1?\nA. x\nB. y\n\nQ2?\nA. x\nB. y\nANSWER: A");
    expect($r['questions'])->toHaveCount(1);
    expect($r['errors'])->toBe([['line' => 3, 'message' => 'Missing "ANSWER:" line for the question starting on line 1.']]);
});

it('reports an answer letter that matches no option', function () {
    $r = aiken("Q?\nA. x\nB. y\nANSWER: E");
    expect($r['errors'])->toBe([['line' => 4, 'message' => 'ANSWER E does not match any option (A, B).']])
        ->and($r['questions'])->toBe([]);
});

it('reports an answer that is not a single letter', function () {
    expect(aiken("Q?\nA. x\nB. y\nANSWER: AB")['errors'][0])->toMatchArray(['line' => 4]);
    expect(aiken("Q?\nA. x\nB. y\nANSWER:")['errors'][0]['message'])->toContain('single letter');
});

it('reports too few options', function () {
    $r = aiken("Lonely?\nA. only\nANSWER: A");
    expect($r['errors'][0])->toBe(['line' => 1, 'message' => 'A question needs at least 2 options (found 1).']);
    expect(aiken("No options at all?\nANSWER: A")['errors'][0]['message'])->toContain('found 0');
});

it('reports too many options', function () {
    $opts = implode("\n", array_map(fn ($i) => chr(65 + $i).". o{$i}", range(0, 10))); // A..K
    $r = aiken("Q?\n{$opts}\nANSWER: A");
    expect(collect($r['errors'])->pluck('message'))->toContain('A question can have at most 10 options.');
    expect(collect($r['errors'])->firstWhere('message', 'A question can have at most 10 options.')['line'])->toBe(12);
});

it('reports options out of order and empty options', function () {
    $r = aiken("Q?\nA. x\nC. y\nD.\nANSWER: A");
    expect($r['errors'])->toBe([
        ['line' => 3, 'message' => 'Expected option B, found C.'],
        ['line' => 4, 'message' => 'Expected option C, found D.'],
        ['line' => 4, 'message' => 'Option D is empty.'],
    ]);
});

it('reports text between options', function () {
    $r = aiken("Q?\nA. x\nthis line is not an option\nB. y\nANSWER: A");
    expect($r['errors'])->toBe([['line' => 3, 'message' => 'Unexpected text after the options. Each option must start with a letter and a period, e.g. "C. Text".']])
        ->and($r['questions'])->toBe([]);
});

it('reports a stray ANSWER line', function () {
    $r = aiken("Q?\nA. x\nB. y\nANSWER: A\nANSWER: B");
    expect($r['errors'])->toBe([['line' => 5, 'message' => 'ANSWER line without a question above it.']]);
});

it('reports an empty file', function () {
    expect(aiken('')['errors'])->toBe([['line' => 1, 'message' => 'The file contains no questions.']]);
    expect(aiken("\n \n\t\n")['errors'][0]['message'])->toBe('The file contains no questions.');
});

it('enforces the question limit', function () {
    $q = "Q?\nA. x\nB. y\nANSWER: A\n\n";
    expect(aiken(str_repeat($q, 6))['errors'][0]['message'])->toContain('limit is 5');
});

it('collects every error in one pass, in line order', function () {
    $r = aiken("Q1?\nA. x\nANSWER: A\n\nQ2?\nA. x\nB. y\nANSWER: Z\n\nQ3?\nA. x\nB. y\nANSWER: B");
    expect(array_column($r['errors'], 'line'))->toBe([1, 8])->and($r['questions'])->toHaveCount(1);
});
