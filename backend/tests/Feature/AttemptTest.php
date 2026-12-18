<?php

use App\Jobs\ForceSubmitAttempt;
use App\Models\ActivityProgress;
use App\Models\Attempt;
use App\Models\AttemptAnswer;
use App\Models\AttemptEvent;
use App\Models\AttemptQuestion;
use App\Models\AuditLog;
use App\Models\QuestionOption;
use App\Services\AttemptService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Queue;
use Illuminate\Testing\TestResponse;

beforeEach(function () {
    $this->travelTo(Carbon::parse('2027-02-01 02:00:00', 'UTC'));
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher);
    $this->student = student();
    enrol($this->course, $this->student);
    $this->poolA = poolWith($this->course, 12, 'A');
    $this->poolB = poolWith($this->course, 6, 'B', 2);
    $this->quiz = publishedQuiz($this->course, [[$this->poolA, 10], [$this->poolB, 5]]);
});

function start($student, $quiz, array $over = []): TestResponse
{
    return test()->actingAs($student)->postJson("/api/v1/quizzes/{$quiz->id}/attempts", [
        'disclosure_accepted' => true, 'disclosure_version' => $quiz->disclosure_version, 'fingerprint' => 'fp-1', ...$over,
    ]);
}

function correctOption(int $questionId): int
{
    return QuestionOption::where('question_id', $questionId)->where('is_correct', true)->value('id');
}

function wrongOption(int $questionId): int
{
    return QuestionOption::where('question_id', $questionId)->where('is_correct', false)->value('id');
}

// Acceptance criterion 5
it('refuses to start without accepting the current disclosure', function () {
    start($this->student, $this->quiz, ['disclosure_accepted' => false])->assertUnprocessable()->assertJsonValidationErrors('disclosure_accepted');
    start($this->student, $this->quiz, ['disclosure_version' => 'old'])->assertUnprocessable()->assertJsonValidationErrors('disclosure_accepted');
    $this->actingAs($this->student)->postJson("/api/v1/quizzes/{$this->quiz->id}/attempts", [])->assertUnprocessable();
    expect(Attempt::count())->toBe(0);

    $this->actingAs($this->student)->getJson("/api/v1/quizzes/{$this->quiz->id}/disclosure")->assertOk()
        ->assertJsonPath('version', $this->quiz->disclosure_version)
        ->assertJsonFragment(['Your MAC address is not recorded. Web browsers cannot read it.']);

    start($this->student, $this->quiz)->assertCreated()->assertJsonPath('resumed', false);
    $a = Attempt::first();
    expect($a->disclosure_version)->toBe($this->quiz->disclosure_version)->and($a->disclosure_accepted_at)->not->toBeNull()
        ->and($a->start_fingerprint)->toBe('fp-1')->and($a->start_ip)->toBe('127.0.0.1');
});

// Acceptance criterion 6
it('draws different questions and option orders per student, and keeps them on refresh', function () {
    $other = student();
    enrol($this->course, $other);
    $mine = start($this->student, $this->quiz)->assertCreated()->json();
    $theirs = start($other, $this->quiz)->assertCreated()->json();

    expect($mine['questions'])->toHaveCount(15)->and((float) $mine['max_score'])->toBe(20.0);
    $layout = fn ($a) => collect($a['questions'])->map(fn ($q) => [$q['id'], collect($q['options'])->pluck('id')->all()])->all();
    expect($layout($mine))->not->toBe($layout($theirs));
    // No correct-answer flag leaks to the student.
    expect(collect($mine['questions'])->flatMap(fn ($q) => $q['options'])->every(fn ($o) => ! array_key_exists('is_correct', $o)))->toBeTrue();

    $refreshed = $this->actingAs($this->student)->getJson("/api/v1/attempts/{$mine['id']}")->assertOk()->json();
    expect($layout($refreshed))->toBe($layout($mine));
    $resumed = start($this->student, $this->quiz)->assertOk()->assertJsonPath('resumed', true)->json();
    expect($layout($resumed))->toBe($layout($mine));

    // Pool rules: exactly 10 from A and 5 from B.
    $pools = AttemptQuestion::where('attempt_id', $mine['id'])->with('question')->get()->countBy(fn ($aq) => $aq->question->pool_id);
    expect($pools->get($this->poolA->id))->toBe(10)->and($pools->get($this->poolB->id))->toBe(5);
});

// Acceptance criterion 7
it('resumes with saved answers and the reduced remaining time', function () {
    $a = start($this->student, $this->quiz)->json();
    $q = $a['questions'][0];
    $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$q['id']}", ['option_id' => $q['options'][2]['id'], 'client_seq' => 1])
        ->assertOk()->assertJsonPath('applied', true)->assertJsonPath('remaining_seconds', 1800);

    $this->travel(12)->minutes(); // browser closed meanwhile
    $back = $this->actingAs($this->student)->getJson("/api/v1/attempts/{$a['id']}")->assertOk();
    expect($back->json('remaining_seconds'))->toBe(18 * 60)
        ->and($back->json('questions.0.answer.option_id'))->toBe($q['options'][2]['id'])
        ->and($back->json('server_now'))->toBe(now()->toIso8601String());
});

it('makes autosave idempotent and ignores out-of-order saves', function () {
    $a = start($this->student, $this->quiz)->json();
    $q = $a['questions'][0];
    $url = "/api/v1/attempts/{$a['id']}/answers/{$q['id']}";
    [$first, $second] = [$q['options'][0]['id'], $q['options'][1]['id']];

    $this->actingAs($this->student)->putJson($url, ['option_id' => $first, 'client_seq' => 1])->assertJsonPath('applied', true);
    $this->actingAs($this->student)->putJson($url, ['option_id' => $second, 'client_seq' => 3])->assertJsonPath('option_id', $second);
    // A retried older request arrives late: ignored.
    $this->actingAs($this->student)->putJson($url, ['option_id' => $first, 'client_seq' => 2])
        ->assertOk()->assertJsonPath('applied', false)->assertJsonPath('option_id', $second)->assertJsonPath('client_seq', 3);
    // The same request twice: harmless.
    $this->actingAs($this->student)->putJson($url, ['option_id' => $second, 'client_seq' => 3])->assertJsonPath('applied', true);

    $ans = AttemptAnswer::first();
    expect($ans->option_id)->toBe($second)->and($ans->change_count)->toBe(2);

    $this->actingAs($this->student)->putJson($url, ['option_id' => wrongOption($this->poolA->questions()->whereNotIn('id', [$q['id']])->value('id')), 'client_seq' => 9])
        ->assertUnprocessable()->assertJsonValidationErrors('option_id');
    $outside = $this->poolA->questions()->whereNotIn('id', collect($a['questions'])->pluck('id'))->value('id');
    $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$outside}", ['option_id' => null, 'client_seq' => 1])->assertNotFound();
    $this->actingAs(student())->putJson($url, ['option_id' => $first, 'client_seq' => 10])->assertForbidden();
});

// Acceptance criterion 8
it('auto-submits and grades when time runs out with the browser closed', function () {
    Queue::fake();
    $a = start($this->student, $this->quiz)->json();
    $q = $a['questions'][0];
    $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$q['id']}", ['option_id' => correctOption($q['id']), 'client_seq' => 1]);

    Queue::assertPushed(ForceSubmitAttempt::class, fn ($job) => $job->attemptId === $a['id']
        && $job->delay->eq(now()->addMinutes(30)->addSeconds(config('lms.exam.grace_seconds') + 1)));

    // Early run (e.g. after extra time moved ends_at): does nothing.
    (new ForceSubmitAttempt($a['id']))->handle(app(AttemptService::class));
    expect(Attempt::find($a['id'])->status)->toBe('in_progress');

    $this->travel(30 * 60 + config('lms.exam.grace_seconds') + 1)->seconds();
    (new ForceSubmitAttempt($a['id']))->handle(app(AttemptService::class));

    $attempt = Attempt::find($a['id']);
    expect($attempt->status)->toBe('graded')->and($attempt->submit_type)->toBe('auto_timeout')
        ->and((float) $attempt->score)->toBe((float) AttemptQuestion::where('attempt_id', $a['id'])->where('question_id', $q['id'])->value('points'))
        // Stamped at the deadline, not when the job happened to run.
        ->and($attempt->submitted_at->equalTo($attempt->ends_at))->toBeTrue();
    expect(ActivityProgress::where('user_id', $this->student->id)->value('status'))->toBe('done');
});

it('also auto-submits through the scheduler sweep, exactly once', function () {
    Queue::fake();
    $a = start($this->student, $this->quiz)->json();
    $service = app(AttemptService::class);

    $this->travel(30)->minutes();
    expect($service->sweep())->toBe(0); // still inside the grace window
    $this->travel(config('lms.exam.grace_seconds') + 1)->seconds();
    expect($service->sweep())->toBe(1)->and($service->sweep())->toBe(0);
    expect(Attempt::find($a['id'])->submit_type)->toBe('auto_timeout');
});

it('accepts answers within the grace period and rejects them after', function () {
    Queue::fake();
    $a = start($this->student, $this->quiz)->json();
    $q = $a['questions'][0];
    $url = "/api/v1/attempts/{$a['id']}/answers/{$q['id']}";

    $this->travel(30 * 60 + 5)->seconds();
    $this->actingAs($this->student)->putJson($url, ['option_id' => $q['options'][0]['id'], 'client_seq' => 1])->assertOk();
    $this->travel(10)->seconds();
    $this->actingAs($this->student)->putJson($url, ['option_id' => $q['options'][1]['id'], 'client_seq' => 2])->assertStatus(409);
    expect(Attempt::find($a['id'])->submit_type)->toBe('auto_timeout');
});

it('caps the attempt at the quiz closing time', function () {
    $this->quiz->update(['closes_at' => now()->addMinutes(10)]);
    $a = start($this->student, $this->quiz)->assertCreated();
    expect($a->json('ends_at'))->toBe(now()->addMinutes(10)->toIso8601String());
});

// Acceptance criterion 9
it('rejects a fourth start when max_attempts is 3, and refreshes do not count', function () {
    Queue::fake();
    $service = app(AttemptService::class);
    for ($i = 1; $i <= 3; $i++) {
        $id = start($this->student, $this->quiz)->assertCreated()->json('id');
        start($this->student, $this->quiz)->assertOk()->assertJsonPath('resumed', true); // refresh
        $this->actingAs($this->student)->getJson("/api/v1/attempts/{$id}")->assertOk();
        $this->actingAs($this->student)->postJson("/api/v1/attempts/{$id}/submit", ['honesty_accepted' => true])->assertOk();
    }
    start($this->student, $this->quiz)->assertUnprocessable()->assertJsonPath('errors.quiz.0', 'You have used all 3 attempt(s) for this quiz.');
    expect(Attempt::count())->toBe(3);

    // A teacher grants one more (audited).
    $this->actingAs($this->teacher)->postJson("/api/v1/quizzes/{$this->quiz->id}/extra-attempt", ['user_id' => $this->student->id, 'reason' => 'Power outage during attempt 3'])
        ->assertOk()->assertJsonPath('attempts_allowed', 4);
    start($this->student, $this->quiz)->assertCreated()->assertJsonPath('attempt_no', 4);
    expect(AuditLog::where('action', 'quiz.extra_attempt')->exists())->toBeTrue();
});

it('refuses to start outside the window, for non-students, and for students not enrolled', function () {
    start(student(), $this->quiz)->assertForbidden();
    start($this->teacher, $this->quiz)->assertForbidden();
    $this->quiz->update(['opens_at' => now()->addHour()]);
    start($this->student, $this->quiz)->assertUnprocessable()->assertJsonPath('errors.quiz.0', 'This quiz is not open yet.');
    $this->quiz->update(['opens_at' => now()->subDays(2), 'closes_at' => now()->subDay()]);
    start($this->student, $this->quiz)->assertUnprocessable()->assertJsonPath('errors.quiz.0', 'This quiz is closed.');
});

// Acceptance criterion 12
it('rejects manual submit without the honesty statement, then grades by option id', function () {
    $a = start($this->student, $this->quiz)->json();
    foreach ($a['questions'] as $i => $q) {
        $opt = $i < 4 ? correctOption($q['id']) : wrongOption($q['id']);
        $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$q['id']}", ['option_id' => $opt, 'client_seq' => 1])->assertOk();
    }

    $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/submit", [])->assertUnprocessable()->assertJsonValidationErrors('honesty_accepted');
    $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => false])->assertUnprocessable();
    expect(Attempt::find($a['id'])->status)->toBe('in_progress');

    $this->travel(7)->minutes();
    $res = $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true, 'fingerprint' => 'fp-2'])->assertOk();
    $expected = collect($a['questions'])->take(4)->sum(fn ($q) => (float) $q['points']);
    expect((float) $res->json('score'))->toBe($expected)->and($res->json('submit_type'))->toBe('manual')
        ->and($res->json('review.answers_visible'))->toBeFalse()   // default: answers after the quiz closes
        ->and($res->json('questions.0.options.0'))->not->toHaveKey('is_correct');

    $attempt = Attempt::find($a['id']);
    expect($attempt->honesty_accepted_at)->not->toBeNull()->and($attempt->submit_fingerprint)->toBe('fp-2')
        ->and($attempt->submitted_at->equalTo(now()))->toBeTrue();
    $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true])->assertStatus(409);
});

it('reveals answers according to the review settings', function () {
    $this->quiz->update(['review_settings' => ['show_score' => 'never', 'show_answers' => 'immediately']]);
    $a = start($this->student, $this->quiz)->json();
    $res = $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true])->assertOk();

    expect($res->json('score'))->toBeNull()->and($res->json('review.answers_visible'))->toBeTrue()
        ->and($res->json('questions.0.result.is_correct'))->toBeFalse()
        ->and(collect($res->json('questions.0.options'))->where('is_correct', true))->toHaveCount(1);
    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/quizzes")->assertJsonPath('data.0.my.kept_score', null);
});

it('stores batched events idempotently with server time', function () {
    $a = start($this->student, $this->quiz)->json();
    $events = [
        ['id' => 'e1', 'type' => 'tab_hidden', 'client_at' => '2020-01-01T00:00:00Z'],
        ['id' => 'e2', 'type' => 'tab_visible', 'duration_ms' => 4200],
    ];
    $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/events", ['events' => $events])->assertOk()->assertJsonPath('stored', 2);
    $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/events", ['events' => $events])->assertOk()->assertJsonPath('stored', 0);
    $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/events", ['events' => [['id' => 'x', 'type' => 'screenshot_upload']]])
        ->assertUnprocessable();

    $saved = AttemptEvent::orderBy('id')->get();
    expect($saved)->toHaveCount(2)->and($saved[0]->occurred_at->equalTo(now()))->toBeTrue()
        ->and($saved[1]->duration_ms)->toBe(4200);
    $this->actingAs($this->teacher)->getJson("/api/v1/attempts/{$a['id']}")->assertOk()
        ->assertJsonPath('events.0.type', 'tab_hidden')->assertJsonPath('student.id', $this->student->id);
});

it('lets the teacher give extra time, reopen and force-submit, all audited', function () {
    Queue::fake();
    $a = start($this->student, $this->quiz)->json();
    $url = "/api/v1/attempts/{$a['id']}";

    $this->actingAs($this->teacher)->postJson("{$url}/extra-time", ['minutes' => 10])->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->actingAs($this->teacher)->postJson("{$url}/extra-time", ['minutes' => 10, 'reason' => 'Has an accommodation'])->assertOk()
        ->assertJsonPath('ends_at', now()->addMinutes(40)->toIso8601String());
    Queue::assertPushed(ForceSubmitAttempt::class, 2);

    $this->travel(35)->minutes();
    expect(app(AttemptService::class)->sweep())->toBe(0); // still within the extended time
    $this->actingAs($this->teacher)->postJson("{$url}/force-submit", ['reason' => 'Left the room'])->assertOk()->assertJsonPath('submit_type', 'teacher_forced');
    $this->actingAs($this->teacher)->postJson("{$url}/reopen", ['minutes' => 15, 'reason' => 'Submitted by mistake'])->assertOk()
        ->assertJsonPath('status', 'in_progress')->assertJsonPath('ends_at', now()->addMinutes(15)->toIso8601String());

    expect(AuditLog::whereIn('action', ['attempt.extra_time', 'attempt.force_submitted', 'attempt.reopened'])->count())->toBe(3);
    $this->actingAs($this->student)->postJson("{$url}/extra-time", ['minutes' => 10, 'reason' => 'please'])->assertForbidden();
    $this->actingAs(teacher())->postJson("{$url}/reopen", ['minutes' => 10, 'reason' => 'x x x'])->assertForbidden();
});

it('lists attempts for the teacher with the kept score', function () {
    $this->quiz->update(['scoring_method' => 'average']);
    $other = student();
    enrol($this->course, $other);
    foreach ([0, 2] as $right) {
        $a = start($this->student, $this->quiz)->json();
        foreach (array_slice($a['questions'], 0, $right) as $q) {
            $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$q['id']}", ['option_id' => correctOption($q['id']), 'client_seq' => 1]);
        }
        $this->actingAs($this->student)->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true]);
    }
    $rows = collect($this->actingAs($this->teacher)->getJson("/api/v1/quizzes/{$this->quiz->id}/attempts")->assertOk()->json('data'));

    expect($rows)->toHaveCount(2);
    $mine = $rows->firstWhere('student.id', $this->student->id);
    $expected = round(collect(Attempt::where('user_id', $this->student->id)->pluck('score'))->avg(), 2);
    expect($mine['attempts'])->toHaveCount(2)->and((float) $mine['kept_score'])->toBe($expected);
    expect($rows->firstWhere('student.id', $other->id)['attempts'])->toBe([]);
    $this->actingAs($this->student)->getJson("/api/v1/quizzes/{$this->quiz->id}/attempts")->assertForbidden();
});

it('locks the pool rules once a student has started', function () {
    start($this->student, $this->quiz)->assertCreated();
    $this->actingAs($this->teacher)->putJson("/api/v1/quizzes/{$this->quiz->id}/pool-rules", ['rules' => [['pool_id' => $this->poolA->id, 'pick_count' => 1]]])
        ->assertUnprocessable()->assertJsonValidationErrors('rules');
    $this->actingAs($this->teacher)->patchJson("/api/v1/quizzes/{$this->quiz->id}", ['is_published' => false])
        ->assertUnprocessable()->assertJsonValidationErrors('is_published');
});
