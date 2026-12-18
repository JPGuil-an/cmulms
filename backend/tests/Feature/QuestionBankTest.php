<?php

use App\Models\AuditLog;
use App\Models\Question;
use App\Models\QuestionPool;
use Illuminate\Http\UploadedFile;

beforeEach(function () {
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher);
    $this->pool = $this->course->pools()->create(['name' => 'Chapter 1']);
});

function q(array $over = []): array
{
    return ['type' => 'single', 'body' => 'What does SQL stand for?', 'points' => 2, 'options' => [
        ['body' => 'Structured Query Language', 'is_correct' => true],
        ['body' => 'Simple Question Language', 'is_correct' => false],
    ], ...$over];
}

it('lets course staff manage pools and questions, and no one else', function () {
    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/pools", ['name' => 'Chapter 2'])
        ->assertCreated()->assertJsonPath('questions_count', 0);
    $id = $this->actingAs($this->teacher)->postJson("/api/v1/pools/{$this->pool->id}/questions", q())
        ->assertCreated()->assertJsonPath('options.0.is_correct', true)->json('id');
    $this->actingAs($this->teacher)->getJson("/api/v1/pools/{$this->pool->id}")->assertOk()
        ->assertJsonPath('questions.0.id', $id)->assertJsonPath('questions.0.used', false);

    $student = student();
    enrol($this->course, $student);
    $this->actingAs($student)->getJson("/api/v1/courses/{$this->course->id}/pools")->assertForbidden();
    $this->actingAs($student)->getJson("/api/v1/pools/{$this->pool->id}")->assertForbidden();
    $this->actingAs(teacher())->postJson("/api/v1/pools/{$this->pool->id}/questions", q())->assertForbidden();
});

it('validates questions: one correct option, 2 to 10 options, true/false has two', function () {
    $url = "/api/v1/pools/{$this->pool->id}/questions";
    $this->actingAs($this->teacher)->postJson($url, q(['options' => [['body' => 'a', 'is_correct' => true], ['body' => 'b', 'is_correct' => true]]]))
        ->assertUnprocessable()->assertJsonValidationErrors('options');
    $this->actingAs($this->teacher)->postJson($url, q(['options' => [['body' => 'a', 'is_correct' => true]]]))
        ->assertUnprocessable()->assertJsonValidationErrors('options');
    $this->actingAs($this->teacher)->postJson($url, q(['type' => 'true_false', 'options' => [
        ['body' => 'True', 'is_correct' => true], ['body' => 'False', 'is_correct' => false], ['body' => 'Maybe', 'is_correct' => false],
    ]]))->assertUnprocessable()->assertJsonValidationErrors('options');
});

it('freezes a question once students have answered it, but allows a copy', function () {
    $pool = poolWith($this->course, 2);
    $quiz = publishedQuiz($this->course, [[$pool, 2]]);
    $student = student();
    enrol($this->course, $student);
    $this->actingAs($student)->postJson("/api/v1/quizzes/{$quiz->id}/attempts", ['disclosure_accepted' => true, 'disclosure_version' => $quiz->disclosure_version]);
    $question = $pool->questions()->first();

    $this->actingAs($this->teacher)->patchJson("/api/v1/questions/{$question->id}", ['body' => 'Changed'])
        ->assertUnprocessable()->assertJsonValidationErrors('question');
    $copy = $this->actingAs($this->teacher)->postJson("/api/v1/questions/{$question->id}/duplicate")->assertCreated();
    expect($copy->json('body'))->toBe($question->body)->and($copy->json('options'))->toHaveCount(4);
});

// Acceptance criterion 13
it('shows line-numbered Aiken errors and saves nothing until the file is fixed', function () {
    $bad = "What does SQL stand for?\r\nA. Structured Query Language\r\nB. Simple Question Language\r\nANSWER: E\r\n\r\nGood?\r\nA. yes\r\nB. no\r\nANSWER: A\r\n";
    $url = "/api/v1/pools/{$this->pool->id}/import-aiken";

    $this->actingAs($this->teacher)->postJson("{$url}/preview", ['text' => $bad])->assertOk()
        ->assertJsonPath('can_import', false)
        ->assertJsonPath('errors.0', ['line' => 4, 'message' => 'ANSWER E does not match any option (A, B).'])
        ->assertJsonCount(1, 'questions');
    $this->actingAs($this->teacher)->postJson("{$url}/confirm", ['text' => $bad])->assertUnprocessable()
        ->assertJsonPath('lines.0.line', 4);
    expect(Question::count())->toBe(0);

    $fixed = str_replace('ANSWER: E', 'ANSWER: A', $bad);
    $file = UploadedFile::fake()->createWithContent('chapter1.txt', $fixed);
    $this->actingAs($this->teacher)->post("{$url}/preview", ['file' => $file], ['Accept' => 'application/json'])
        ->assertOk()->assertJsonPath('can_import', true)->assertJsonCount(2, 'questions');
    $this->actingAs($this->teacher)->post("{$url}/confirm", ['file' => UploadedFile::fake()->createWithContent('chapter1.txt', $fixed), 'points' => 2],
        ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('imported', 2);

    $saved = Question::with('options')->orderBy('id')->get();
    expect($saved)->toHaveCount(2)
        ->and($saved[0]->options->firstWhere('is_correct', true)->body)->toBe('Structured Query Language')
        ->and((float) $saved[0]->points)->toBe(2.0);
    expect(AuditLog::where('action', 'questions.aiken_imported')->exists())->toBeTrue();
});

it('refuses to delete a pool that a quiz uses', function () {
    $pool = poolWith($this->course, 3);
    publishedQuiz($this->course, [[$pool, 2]]);
    $this->actingAs($this->teacher)->deleteJson("/api/v1/pools/{$pool->id}")->assertUnprocessable();
    $this->actingAs($this->teacher)->deleteJson("/api/v1/pools/{$this->pool->id}")->assertNoContent();
    expect(QuestionPool::find($this->pool->id))->toBeNull();
});

it('validates quiz settings and refuses to publish without enough questions', function () {
    $pool = poolWith($this->course, 3, 'Small');
    $url = "/api/v1/courses/{$this->course->id}/quizzes";

    $this->actingAs($this->teacher)->postJson($url, ['title' => 'Q', 'opens_at' => now()->toIso8601String(), 'closes_at' => now()->subHour()->toIso8601String()])
        ->assertUnprocessable()->assertJsonValidationErrors('closes_at');
    $this->actingAs($this->teacher)->postJson($url, ['title' => 'Q', 'violation_policy' => 'auto_submit'])
        ->assertUnprocessable()->assertJsonValidationErrors('violation_threshold');
    $this->actingAs($this->teacher)->postJson($url, ['title' => 'Q', 'is_published' => true, 'rules' => [['pool_id' => $pool->id, 'pick_count' => 5]]])
        ->assertUnprocessable()->assertJsonValidationErrors('rules');

    $other = courseFor(teacher());
    $foreign = poolWith($other, 5);
    $this->actingAs($this->teacher)->postJson($url, ['title' => 'Q', 'rules' => [['pool_id' => $foreign->id, 'pick_count' => 1]]])
        ->assertUnprocessable()->assertJsonValidationErrors('rules');

    $quiz = $this->actingAs($this->teacher)->postJson($url, ['title' => 'Draft', 'rules' => [['pool_id' => $pool->id, 'pick_count' => 2]]])
        ->assertCreated()->assertJsonPath('is_published', false)->assertJsonPath('question_count', 2)->json();
    $this->actingAs($this->teacher)->patchJson("/api/v1/quizzes/{$quiz['id']}", ['is_published' => true])
        ->assertOk()->assertJsonPath('is_published', true);
});

it('hides unpublished quizzes from students and publishes them to the dashboard', function () {
    $pool = poolWith($this->course, 3);
    $student = student();
    enrol($this->course, $student);
    $draft = publishedQuiz($this->course, [[$pool, 2]], ['is_published' => false, 'title' => 'Draft']);
    $live = publishedQuiz($this->course, [[$pool, 2]], ['title' => 'Live']);

    $this->actingAs($student)->getJson("/api/v1/courses/{$this->course->id}/quizzes")->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Live')
        ->assertJsonPath('data.0.my.attempts_allowed', 3)->assertJsonMissingPath('data.0.rules');
    $this->actingAs($student)->getJson("/api/v1/quizzes/{$draft->id}")->assertForbidden();
    $this->actingAs($student)->getJson('/api/v1/me/dashboard')->assertJsonPath('groups.due_soon.0.ref', ['type' => 'quiz', 'id' => $live->id]);
    expect($student->notifications()->first()->data['title'])->toBe('New quiz: Live');
});
