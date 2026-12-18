<?php

use App\Models\Attempt;
use App\Models\AttemptEvent;
use App\Models\ConsentLog;
use App\Models\Term;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

it('serves the privacy notice without signing in', function () {
    $this->getJson('/api/v1/privacy')->assertOk()
        ->assertJsonPath('version', config('privacy.version'))
        ->assertJsonStructure(['sections' => [['heading', 'rows' => [['data', 'purpose', 'retention']]]], 'rights', 'dpo_contact', 'exam_disclosure' => ['items']]);
});

it('blocks the API until the current privacy notice is acknowledged, then logs consent', function () {
    $user = student(['privacy_ack_version' => null, 'privacy_ack_at' => null]);
    $this->actingAs($user)->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('user.privacy_ack_required', true);
    $this->actingAs($user)->getJson('/api/v1/courses')->assertForbidden()->assertJsonPath('code', 'privacy_ack_required');

    $this->actingAs($user)->postJson('/api/v1/privacy/acknowledge', ['version' => 'old'])->assertStatus(409);
    $this->actingAs($user)->postJson('/api/v1/privacy/acknowledge', ['version' => config('privacy.version')])->assertOk();
    $this->actingAs($user)->postJson('/api/v1/privacy/acknowledge', ['version' => config('privacy.version')])->assertOk(); // idempotent

    expect(ConsentLog::where('user_id', $user->id)->where('document_type', 'privacy_notice')->count())->toBe(1);
    $this->actingAs($user)->getJson('/api/v1/courses')->assertOk();
    $this->actingAs($user)->getJson('/api/v1/me/consents')->assertOk()->assertJsonPath('data.0.document_type', 'privacy_notice');

    // A new version asks again.
    config(['privacy.version' => '2099.1']);
    $this->actingAs($user)->getJson('/api/v1/courses')->assertForbidden();
});

it('logs the exam disclosure acceptance in the consent log', function () {
    $teacher = teacher();
    $course = courseFor($teacher);
    $s = student();
    enrol($course, $s);
    $quiz = publishedQuiz($course, [[poolWith($course, 3), 3]]);
    $this->actingAs($s)->postJson("/api/v1/quizzes/{$quiz->id}/attempts", ['disclosure_accepted' => true, 'disclosure_version' => $quiz->disclosure_version])->assertSuccessful();

    expect(ConsentLog::where('user_id', $s->id)->where('document_type', 'exam_disclosure')->value('version'))->toBe($quiz->disclosure_version);
});

it('purges exam integrity data after the retention period but keeps scores', function () {
    $teacher = teacher();
    $old = Term::create(['name' => 'Old', 'school_year' => '2024-2025', 'semester' => '1st', 'starts_on' => now()->subYears(2), 'ends_on' => now()->subDays(400)]);
    $current = Term::create(['name' => 'Now', 'school_year' => '2026-2027', 'semester' => '1st', 'starts_on' => now()->subMonth(), 'ends_on' => now()->addMonths(3)]);
    $mk = function (Term $term) use ($teacher) {
        $course = courseFor($teacher, ['term_id' => $term->id]);
        $quiz = publishedQuiz($course, [[poolWith($course, 2), 2]]);
        $s = student();
        $a = Attempt::create(['quiz_id' => $quiz->id, 'user_id' => $s->id, 'attempt_no' => 1, 'status' => 'graded', 'started_at' => now()->subHour(),
            'submitted_at' => now(), 'score' => 2, 'max_score' => 2, 'disclosure_version' => 'x', 'disclosure_accepted_at' => now(),
            'start_ip' => '10.0.0.1', 'submit_ip' => '10.0.0.2', 'start_user_agent' => 'UA', 'start_fingerprint' => 'fp', 'last_ip' => '10.0.0.2']);
        AttemptEvent::create(['attempt_id' => $a->id, 'client_id' => 'e1-'.$a->id, 'type' => 'blur', 'occurred_at' => now()]);
        DB::table('attempt_answer_changes')->insert(['attempt_id' => $a->id, 'question_id' => 1, 'client_seq' => 1, 'saved_at' => now()]);

        return $a;
    };
    $expired = $mk($old);
    $recent = $mk($current);

    $this->artisan('lms:purge-exam-integrity')->expectsOutput('Purged integrity data from 1 attempt(s).')->assertSuccessful();

    $expired->refresh();
    expect($expired->start_ip)->toBeNull()->and($expired->start_user_agent)->toBeNull()->and($expired->start_fingerprint)->toBeNull()
        ->and($expired->last_ip)->toBeNull()->and($expired->integrity_purged_at)->not->toBeNull()
        ->and((float) $expired->score)->toBe(2.0)
        ->and(AttemptEvent::where('attempt_id', $expired->id)->count())->toBe(0)
        ->and(DB::table('attempt_answer_changes')->where('attempt_id', $expired->id)->count())->toBe(0);
    expect($recent->refresh()->start_ip)->toBe('10.0.0.1')->and(AttemptEvent::where('attempt_id', $recent->id)->count())->toBe(1);

    // Running again does nothing.
    $this->artisan('lms:purge-exam-integrity')->expectsOutput('Purged integrity data from 0 attempt(s).');
});

it('deletes old read notifications only', function () {
    $u = student();
    $row = fn ($read) => ['id' => (string) Str::uuid(), 'type' => 'course.announcement', 'notifiable_type' => $u->getMorphClass(), 'notifiable_id' => $u->id,
        'data' => '{}', 'read_at' => $read, 'created_at' => now()->subYear(), 'updated_at' => now()];
    DB::table('notifications')->insert([$row(now()->subDays(200)), $row(now()->subDays(10)), $row(null)]);
    $this->artisan('lms:purge-notifications')->expectsOutput('Deleted 1 read notification(s).');
    expect(DB::table('notifications')->count())->toBe(2);
});
