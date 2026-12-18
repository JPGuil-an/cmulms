<?php

use App\Models\Attempt;
use App\Models\AttemptEvent;
use App\Models\AuditLog;
use App\Models\QuestionOption;
use App\Services\ItemAnalysis;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;

beforeEach(function () {
    $this->travelTo(Carbon::parse('2027-02-01 02:00:00', 'UTC'));
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher);
    $this->student = student();
    enrol($this->course, $this->student);
    $this->pool = poolWith($this->course, 6, 'P');
});

function begin($student, $quiz, array $over = [], array $server = []): TestResponse
{
    return test()->actingAs($student)->withServerVariables($server)->postJson("/api/v1/quizzes/{$quiz->id}/attempts", [
        'disclosure_accepted' => true, 'disclosure_version' => $quiz->disclosure_version, 'fingerprint' => 'fp-1', ...$over,
    ]);
}

function sendEvents($student, int $attemptId, array $events, array $headers = []): TestResponse
{
    return test()->actingAs($student)->withHeaders($headers)->postJson("/api/v1/attempts/{$attemptId}/events", ['events' => $events]);
}

/** A leave event at a given number of seconds after the frozen "now", as the browser reports it. */
function leave(string $id, string $type, float $atSeconds): array
{
    return ['id' => $id, 'type' => $type, 'client_at' => now()->addMilliseconds((int) ($atSeconds * 1000))->toIso8601ZuluString('millisecond')];
}

it('counts one violation per departure, not per browser event, and warns under the warn policy', function () {
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]], ['violation_policy' => 'warn']);
    $a = begin($this->student, $quiz)->assertCreated()->json();

    // Switching tabs fires blur and visibilitychange together: one episode.
    $batch = [leave('b1', 'blur', 0), leave('h1', 'tab_hidden', 0.2)];
    sendEvents($this->student, $a['id'], $batch)->assertOk()
        ->assertJsonPath('violation_count', 1)->assertJsonPath('warn', true)->assertJsonPath('status', 'in_progress');
    // A retried batch changes nothing.
    sendEvents($this->student, $a['id'], $batch)->assertOk()->assertJsonPath('violation_count', 1)->assertJsonPath('warn', false);
    // Returning, copy attempts and the mouse leaving are logged but are not violations.
    sendEvents($this->student, $a['id'], [['id' => 'v1', 'type' => 'tab_visible', 'duration_ms' => 8000], leave('c1', 'copy', 9),
        leave('m1', 'mouse_leave', 9.5)])->assertOk()->assertJsonPath('violation_count', 1)->assertJsonPath('warn', false);
    sendEvents($this->student, $a['id'], [leave('f1', 'fullscreen_exit', 20)])->assertOk()->assertJsonPath('violation_count', 2);

    $this->actingAs($this->student)->getJson("/api/v1/attempts/{$a['id']}")->assertJsonPath('violation_count', 2);
    expect(Attempt::find($a['id'])->status)->toBe('in_progress');
});

it('auto-submits on the server once the threshold is reached, and only counts after a reopen', function () {
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]], ['violation_policy' => 'auto_submit', 'violation_threshold' => 3]);
    $a = begin($this->student, $quiz)->json();
    $q = $a['questions'][0]['id'];
    $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$q}", ['option_id' => QuestionOption::where('question_id', $q)->where('is_correct', true)->value('id'), 'client_seq' => 1])->assertOk();

    sendEvents($this->student, $a['id'], [leave('1', 'tab_hidden', 0), leave('2', 'tab_hidden', 10)])->assertJsonPath('violation_count', 2)->assertJsonPath('status', 'in_progress');
    sendEvents($this->student, $a['id'], [leave('3', 'blur', 20)])->assertOk()
        ->assertJsonPath('violation_count', 3)->assertJsonPath('status', 'graded')->assertJsonPath('submit_type', 'auto_violation');

    $attempt = Attempt::find($a['id']);
    expect($attempt->submit_type)->toBe('auto_violation')->and((float) $attempt->score)->toBe(1.0)->and($attempt->honesty_accepted_at)->toBeNull();
    $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$q}", ['option_id' => null, 'client_seq' => 2])->assertStatus(409);

    // The teacher reopens: earlier violations stay in the record but no longer count.
    $this->travel(1)->minutes();
    $this->actingAs($this->teacher)->postJson("/api/v1/attempts/{$a['id']}/reopen", ['minutes' => 10, 'reason' => 'Fire drill'])->assertOk();
    sendEvents($this->student, $a['id'], [leave('4', 'tab_hidden', 0)])->assertJsonPath('violation_count', 1)->assertJsonPath('status', 'in_progress');
    expect(AttemptEvent::where('attempt_id', $a['id'])->count())->toBe(4);
});

it('never submits under the log-only policy', function () {
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]], ['violation_policy' => 'log_only']);
    $a = begin($this->student, $quiz)->json();
    $events = array_map(fn ($i) => leave("e{$i}", 'tab_hidden', $i * 10), range(1, 12));
    sendEvents($this->student, $a['id'], $events)->assertJsonPath('violation_count', 12)->assertJsonPath('warn', false)->assertJsonPath('status', 'in_progress');
});

it('does not let the browser report IP or device changes itself', function () {
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]]);
    $a = begin($this->student, $quiz)->json();
    foreach (['ip_changed', 'device_changed'] as $type) {
        sendEvents($this->student, $a['id'], [['id' => 'x', 'type' => $type]])->assertUnprocessable();
    }
});

it('flags IP and device changes during the attempt once each', function () {
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]]);
    $a = begin($this->student, $quiz)->json();
    $q = $a['questions'][0]['id'];
    $save = fn ($seq, $ip, $fp) => $this->actingAs($this->student)->withServerVariables(['REMOTE_ADDR' => $ip])
        ->withHeaders(['X-Device-Fingerprint' => $fp])
        ->putJson("/api/v1/attempts/{$a['id']}/answers/{$q}", ['option_id' => null, 'client_seq' => $seq])->assertOk();

    $save(1, '127.0.0.1', 'fp-1');
    expect(AttemptEvent::count())->toBe(0);
    $save(2, '10.1.2.3', 'fp-2');
    $save(3, '10.1.2.3', 'fp-2');
    expect(AttemptEvent::where('type', 'ip_changed')->get())->toHaveCount(1)
        ->and(AttemptEvent::where('type', 'ip_changed')->first()->meta)->toBe(['from' => '127.0.0.1', 'to' => '10.1.2.3'])
        ->and(AttemptEvent::where('type', 'device_changed')->count())->toBe(1);

    // Resuming on a third device is flagged too; so is submitting from yet another.
    begin($this->student, $quiz, ['fingerprint' => 'fp-3'], ['REMOTE_ADDR' => '10.1.2.3'])->assertOk()->assertJsonPath('resumed', true);
    $this->actingAs($this->student)->withServerVariables(['REMOTE_ADDR' => '10.1.2.3'])
        ->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true, 'fingerprint' => 'fp-4'])->assertOk();
    expect(AttemptEvent::where('type', 'device_changed')->count())->toBe(3)
        ->and(Attempt::find($a['id'])->submit_fingerprint)->toBe('fp-4');
});

it('refuses phones and tablets when the quiz is desktop only', function () {
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]], ['desktop_only' => true]);
    $phone = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
    begin($this->student, $quiz, [], ['HTTP_USER_AGENT' => $phone])->assertUnprocessable()->assertJsonValidationErrors('quiz');
    begin($this->student, $quiz, [], ['HTTP_USER_AGENT' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0'])->assertCreated();
});

// Acceptance criterion 10
it('gives the teacher an integrity report with counts, a timeline and the answer changes', function () {
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]]);
    $a = begin($this->student, $quiz)->json();
    $q = $a['questions'][0];
    foreach ([[1, $q['options'][2]['id']], [2, $q['options'][0]['id']], [3, null]] as [$seq, $opt]) {
        $this->actingAs($this->student)->putJson("/api/v1/attempts/{$a['id']}/answers/{$q['id']}", ['option_id' => $opt, 'client_seq' => $seq])->assertOk();
    }
    sendEvents($this->student, $a['id'], [
        leave('1', 'blur', 0), leave('2', 'tab_hidden', 0.1), ['id' => '3', 'type' => 'tab_visible', 'duration_ms' => 12_400],
        leave('4', 'copy', 20), leave('5', 'paste', 21), leave('6', 'printscreen', 22), leave('7', 'fullscreen_exit', 30),
        ['id' => '8', 'type' => 'face_missing', 'duration_ms' => 6000], ['id' => '9', 'type' => 'multiple_faces', 'duration_ms' => 3000],
        ['id' => '10', 'type' => 'camera_off'], ['id' => '11', 'type' => 'camera_restored', 'duration_ms' => 15_000],
    ])->assertOk();
    $this->actingAs($this->student)->withServerVariables(['REMOTE_ADDR' => '10.9.9.9'])
        ->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true])->assertOk();

    $r = $this->actingAs($this->teacher)->getJson("/api/v1/attempts/{$a['id']}/report")->assertOk()->json();
    expect($r['summary'])->toMatchArray([
        'tab_leaves' => 1, 'away_seconds' => 12, 'copy' => 1, 'paste' => 1, 'printscreen' => 1, 'fullscreen_exits' => 1,
        'face_missing' => 1, 'face_missing_seconds' => 6, 'multiple_faces' => 1, 'camera_off' => 1, 'camera_off_seconds' => 15,
        'ip_changes' => 1, 'violation_count' => 2, 'time_taken_seconds' => 0,
    ]);
    expect(collect($r['timeline'])->pluck('type'))->toContain('ip_changed', 'face_missing')
        ->and($r['answer_changes'])->toHaveCount(3)
        ->and(collect($r['answer_changes'])->pluck('choice')->all())->toBe(['C', 'A', null])
        ->and($r['student']['id'])->toBe($this->student->id);

    $this->actingAs($this->student)->getJson("/api/v1/attempts/{$a['id']}/report")->assertForbidden();
    $this->actingAs(teacher())->getJson("/api/v1/attempts/{$a['id']}/report")->assertForbidden();
});

it('analyses items over each student\'s first graded attempt', function () {
    $pool = poolWith($this->course, 4, 'IA');
    $quiz = publishedQuiz($this->course, [[$pool, 4]], ['shuffle_questions' => false]);
    $qids = $pool->questions()->orderBy('id')->pluck('id')->all();
    $students = [$this->student, student(), student(), student(), student()];
    enrol($this->course, ...array_slice($students, 1));

    // Student k answers the first (4 - k) questions correctly and the rest wrong.
    foreach ($students as $k => $s) {
        $a = begin($s, $quiz)->assertCreated()->json();
        foreach ($qids as $i => $qid) {
            $right = QuestionOption::where('question_id', $qid)->where('is_correct', true)->value('id');
            $wrong = QuestionOption::where('question_id', $qid)->where('is_correct', false)->orderBy('id')->value('id');
            $this->actingAs($s)->putJson("/api/v1/attempts/{$a['id']}/answers/{$qid}", ['option_id' => $i < 4 - $k ? $right : $wrong, 'client_seq' => 1])->assertOk();
        }
        $this->actingAs($s)->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true])->assertOk();
    }
    // A second, perfect attempt by the weakest student is not part of the analysis.
    $again = begin($students[4], $quiz)->assertCreated()->json();
    foreach ($qids as $qid) {
        $this->actingAs($students[4])->putJson("/api/v1/attempts/{$again['id']}/answers/{$qid}",
            ['option_id' => QuestionOption::where('question_id', $qid)->where('is_correct', true)->value('id'), 'client_seq' => 1]);
    }
    $this->actingAs($students[4])->postJson("/api/v1/attempts/{$again['id']}/submit", ['honesty_accepted' => true])->assertOk();

    $r = $this->actingAs($this->teacher)->getJson("/api/v1/quizzes/{$quiz->id}/item-analysis")->assertOk()->json();
    expect($r['students'])->toBe(5)->and($r['score']['mean'])->toEqual(2.0);
    $items = collect($r['items'])->keyBy('question_id');
    expect(collect($r['items'])->pluck('question_id')->all())->toBe(array_reverse($qids)) // hardest first
        ->and($items[$qids[0]]['difficulty'])->toEqual(0.8)
        ->and($items[$qids[3]]['difficulty'])->toEqual(0.2)
        ->and($items[$qids[3]]['discrimination'])->toEqual(1.0)
        ->and(collect($items[$qids[3]]['options'])->firstWhere('is_correct', true)['count'])->toBe(1)
        ->and(collect($items[$qids[3]]['options'])->sum('count'))->toBe(5);

    $this->actingAs($this->student)->getJson("/api/v1/quizzes/{$quiz->id}/item-analysis")->assertForbidden();
    expect(ItemAnalysis::forQuiz(publishedQuiz($this->course, [[$pool, 1]]))['students'])->toBe(0);
});

it('exports results and the integrity summary as CSV, safely and audited', function () {
    $evil = student(['full_name' => '=HYPERLINK("http://x")']);
    enrol($this->course, $evil);
    $quiz = publishedQuiz($this->course, [[$this->pool, 4]]);
    $a = begin($evil, $quiz)->json();
    sendEvents($evil, $a['id'], [leave('1', 'tab_hidden', 0), leave('2', 'copy', 5)]);
    $this->actingAs($evil)->postJson("/api/v1/attempts/{$a['id']}/submit", ['honesty_accepted' => true])->assertOk();

    $res = $this->actingAs($this->teacher)->get("/api/v1/quizzes/{$quiz->id}/export.csv")->assertOk();
    expect($res->headers->get('content-type'))->toContain('text/csv');
    $lines = array_map('str_getcsv', preg_split('/\r?\n/', trim(substr($res->streamedContent(), 3))));
    expect($lines)->toHaveCount(2)->and($lines[0][0])->toBe('ID number')
        ->and($lines[1][1])->toBe('\'=HYPERLINK("http://x")')
        ->and($lines[1][array_search('Tab/window leaves', $lines[0])])->toBe('1')
        ->and($lines[1][array_search('Copy/cut/paste/right-click', $lines[0])])->toBe('1')
        ->and($lines[1][array_search('Submission', $lines[0])])->toBe('manual');
    expect(AuditLog::where('action', 'quiz.exported')->count())->toBe(1);

    $this->actingAs($evil)->get("/api/v1/quizzes/{$quiz->id}/export.csv")->assertForbidden();
});
