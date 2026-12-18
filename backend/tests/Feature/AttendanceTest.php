<?php

use App\Models\ActivityProgress;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Services\AttendanceCode;
use App\Services\AttendanceService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

beforeEach(function () {
    Storage::fake('local');
    $this->travelTo(Carbon::parse('2026-03-02 01:00:00', 'UTC')); // 9:00 AM Manila
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher);
    $this->student = student();
    enrol($this->course, $this->student);
});

function makeSession($t, $course, array $data = []): array
{
    return test()->actingAs($t)->postJson("/api/v1/courses/{$course->id}/attendance-sessions", [
        'title' => 'Lecture 1',
        'opens_at' => now()->subMinutes(5)->toIso8601String(),
        'closes_at' => now()->addHour()->toIso8601String(),
        'late_after' => now()->addMinutes(10)->toIso8601String(),
        ...$data,
    ])->assertCreated()->json('data');
}

function photo(): UploadedFile
{
    return UploadedFile::fake()->image('capture.jpg', 640, 480);
}

function checkIn($student, int $sessionId, ?string $code = null): TestResponse
{
    $token = test()->actingAs($student)->postJson("/api/v1/attendance-sessions/{$sessionId}/verify-code", ['code' => $code])
        ->assertOk()->json('token');

    return test()->actingAs($student)->post("/api/v1/attendance-sessions/{$sessionId}/submit",
        ['token' => $token, 'photo' => photo()], ['Accept' => 'application/json']);
}

function currentCode(int $sessionId): string
{
    return app(AttendanceCode::class)->current(AttendanceSession::find($sessionId))['code'];
}

it('lets the course teacher create a session, which becomes a dashboard activity', function () {
    $s = makeSession($this->teacher, $this->course);

    expect($s['state'])->toBe('open')->and($s['activity_id'])->not->toBeNull();
    $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertOk()
        ->assertJsonPath('groups.due_soon.0.type', 'attendance')
        ->assertJsonPath('groups.due_soon.0.ref.type', 'attendancesession');
    expect($this->student->notifications()->first()->type)->toBe('course.attendance');
    expect(AuditLog::where('action', 'attendance.session_created')->exists())->toBeTrue();
});

it('forbids students and other teachers from managing sessions', function () {
    $this->actingAs($this->student)->postJson("/api/v1/courses/{$this->course->id}/attendance-sessions", ['title' => 'x'])->assertForbidden();
    $s = makeSession($this->teacher, $this->course);
    $other = teacher();
    $this->actingAs($other)->patchJson("/api/v1/attendance-sessions/{$s['id']}", ['title' => 'x'])->assertForbidden();
    $this->actingAs($other)->getJson("/api/v1/attendance-sessions/{$s['id']}/records")->assertForbidden();
    $this->actingAs($this->student)->getJson("/api/v1/attendance-sessions/{$s['id']}/records")->assertForbidden();
});

it('validates the check-in window', function () {
    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/attendance-sessions", [
        'title' => 'Bad', 'opens_at' => now()->toIso8601String(), 'closes_at' => now()->subMinute()->toIso8601String(),
    ])->assertUnprocessable()->assertJsonValidationErrors('closes_at');

    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/attendance-sessions", [
        'title' => 'Bad', 'opens_at' => now()->toIso8601String(), 'closes_at' => now()->addHour()->toIso8601String(),
        'late_after' => now()->addHours(2)->toIso8601String(),
    ])->assertUnprocessable()->assertJsonValidationErrors('late_after');
});

// Acceptance criterion 4
it('makes capture impossible without the correct code and records server time', function () {
    $s = makeSession($this->teacher, $this->course, ['requires_code' => true]);
    $url = "/api/v1/attendance-sessions/{$s['id']}";

    // The student never receives the code.
    $this->actingAs($this->student)->getJson($url)->assertOk()->assertJsonMissingPath('code');

    // No token: submission refused.
    $this->actingAs($this->student)->post("{$url}/submit", ['token' => 'made-up', 'photo' => photo()], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonValidationErrors('token');

    // Wrong code: no token is issued.
    $this->actingAs($this->student)->postJson("{$url}/verify-code", ['code' => 'WRONG1'])
        ->assertUnprocessable()->assertJsonValidationErrors('code')->assertJsonMissingPath('token');
    $this->actingAs($this->student)->postJson("{$url}/verify-code", [])->assertUnprocessable();

    // Correct code (case and spacing do not matter) -> token -> submit.
    $this->travel(3)->minutes();
    $code = strtolower(currentCode($s['id']));
    $token = $this->actingAs($this->student)->postJson("{$url}/verify-code", ['code' => " {$code} "])->assertOk()->json('token');
    $this->travel(20)->seconds();
    $res = $this->actingAs($this->student)->post("{$url}/submit", [
        'token' => $token, 'photo' => photo(),
        'submitted_at' => '2020-01-01T00:00:00Z', // a client time is ignored
    ], ['Accept' => 'application/json', 'User-Agent' => 'TestBrowser/1.0'])->assertCreated();

    expect($res->json('status'))->toBe('present')
        ->and($res->json('submitted_at'))->toBe(now()->toIso8601String());
    $record = AttendanceRecord::first();
    expect($record->submitted_at->equalTo(now()))->toBeTrue()
        ->and($record->ip)->toBe('127.0.0.1')
        ->and($record->user_agent)->toBe('TestBrowser/1.0');
});

it('accepts each capture token once, only for its own student and session', function () {
    $s = makeSession($this->teacher, $this->course);
    $other = student();
    enrol($this->course, $other);
    $url = "/api/v1/attendance-sessions/{$s['id']}";

    $token = $this->actingAs($this->student)->postJson("{$url}/verify-code")->json('token');

    // Another student cannot use it.
    $this->actingAs($other)->post("{$url}/submit", ['token' => $token, 'photo' => photo()], ['Accept' => 'application/json'])
        ->assertUnprocessable();

    $this->actingAs($this->student)->post("{$url}/submit", ['token' => $token, 'photo' => photo()], ['Accept' => 'application/json'])->assertCreated();
    // Second use, and a fresh verification, are both refused once recorded.
    $this->actingAs($this->student)->post("{$url}/submit", ['token' => $token, 'photo' => photo()], ['Accept' => 'application/json'])->assertStatus(409);
    $this->actingAs($this->student)->postJson("{$url}/verify-code")->assertStatus(409);
});

it('expires capture tokens', function () {
    $s = makeSession($this->teacher, $this->course);
    $url = "/api/v1/attendance-sessions/{$s['id']}";
    $token = $this->actingAs($this->student)->postJson("{$url}/verify-code")->json('token');

    $this->travel(config('lms.attendance.token_ttl_minutes') + 1)->minutes();
    $this->actingAs($this->student)->post("{$url}/submit", ['token' => $token, 'photo' => photo()], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonValidationErrors('token');
});

it('marks check-ins after the late threshold as late', function () {
    $s = makeSession($this->teacher, $this->course);
    $this->travel(15)->minutes();

    checkIn($this->student, $s['id'])->assertCreated()->assertJsonPath('status', 'late');
    $p = ActivityProgress::where('user_id', $this->student->id)->first();
    expect($p->status)->toBe('late');
});

it('refuses check-in before opening, after closing, and for students not enrolled', function () {
    $s = makeSession($this->teacher, $this->course, [
        'opens_at' => now()->addMinutes(30)->toIso8601String(), 'late_after' => null,
    ]);
    $url = "/api/v1/attendance-sessions/{$s['id']}/verify-code";

    $this->actingAs($this->student)->postJson($url)->assertUnprocessable()->assertJsonPath('message', 'Check-in has not opened yet.');
    $this->actingAs(student())->postJson($url)->assertForbidden();
    $this->actingAs($this->teacher)->postJson($url)->assertForbidden();

    $this->travel(2)->hours();
    $this->actingAs($this->student)->postJson($url)->assertUnprocessable()->assertJsonPath('message', 'Check-in for this session is closed.');
});

it('rotates the code, accepting the previous one during the changeover only', function () {
    $s = makeSession($this->teacher, $this->course, [
        'opens_at' => now()->toIso8601String(), 'late_after' => null,
        'requires_code' => true, 'code_rotates_minutes' => 2,
    ]);
    $teacherView = $this->actingAs($this->teacher)->getJson("/api/v1/attendance-sessions/{$s['id']}")->json('data.code');
    expect($teacherView['value'])->toHaveLength(6)
        ->and($teacherView['expires_at'])->toBe(now()->addMinutes(2)->toIso8601String());

    $first = $teacherView['value'];
    $this->travel(3)->minutes();
    $second = currentCode($s['id']);
    expect($second)->not->toBe($first);

    $url = "/api/v1/attendance-sessions/{$s['id']}/verify-code";
    $this->actingAs($this->student)->postJson($url, ['code' => $first])->assertOk();   // previous window
    $this->travel(2)->minutes();
    $this->actingAs($this->student)->postJson($url, ['code' => $first])->assertUnprocessable(); // two windows back
});

it('regenerates the code on request (audited)', function () {
    $s = makeSession($this->teacher, $this->course, ['requires_code' => true]);
    $before = currentCode($s['id']);
    $after = $this->actingAs($this->teacher)->postJson("/api/v1/attendance-sessions/{$s['id']}/code/regenerate")
        ->assertOk()->json('data.code.value');

    expect($after)->not->toBe($before);
    $this->actingAs($this->student)->postJson("/api/v1/attendance-sessions/{$s['id']}/verify-code", ['code' => $before])->assertUnprocessable();
    expect(AuditLog::where('action', 'attendance.code_regenerated')->exists())->toBeTrue();
});

it('stores the photo privately, re-encoded, behind a signed URL', function () {
    $s = makeSession($this->teacher, $this->course);
    $res = checkIn($this->student, $s['id'])->assertCreated();
    $record = AttendanceRecord::first();

    Storage::disk('local')->assertExists($record->photo_path);
    expect($record->photo_path)->toEndWith('.jpg')
        ->and(getimagesizefromstring(Storage::disk('local')->get($record->photo_path))['mime'])->toBe('image/jpeg');

    $roster = $this->actingAs($this->teacher)->getJson("/api/v1/attendance-sessions/{$s['id']}/records")->assertOk();
    $url = $roster->json('data.0.record.photo_url');
    expect($url)->toStartWith('/api/v1/attendance-records/')->toContain('signature=');
    expect($roster->json('data.0.record.ip'))->toBe('127.0.0.1');
    expect($roster->json('data.0.student.full_name'))->toBe($this->student->full_name);

    $this->actingAs($this->teacher)->get($url)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
    $this->actingAs($this->student)->get($res->json('photo_url'))->assertOk(); // their own photo
    $this->actingAs(student())->get($url)->assertForbidden();               // anyone else
    $this->actingAs($this->teacher)->getJson("/api/v1/attendance-records/{$record->id}/photo")->assertForbidden(); // unsigned
    $this->travel(11)->minutes();
    $this->actingAs($this->teacher)->getJson($url)->assertForbidden(); // expired signature
});

it('rejects files that are not images', function () {
    $s = makeSession($this->teacher, $this->course);
    $token = $this->actingAs($this->student)->postJson("/api/v1/attendance-sessions/{$s['id']}/verify-code")->json('token');
    $this->actingAs($this->student)->post("/api/v1/attendance-sessions/{$s['id']}/submit", [
        'token' => $token, 'photo' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf'),
    ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('photo');
});

it('lets the teacher override a status with a reason, audited', function () {
    $s = makeSession($this->teacher, $this->course);
    $this->travel(15)->minutes();
    $id = checkIn($this->student, $s['id'])->json('id');

    $this->actingAs($this->teacher)->patchJson("/api/v1/attendance-records/{$id}", ['status' => 'present'])
        ->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->actingAs($this->teacher)->patchJson("/api/v1/attendance-records/{$id}", ['status' => 'present', 'reason' => 'Jeepney breakdown, has proof'])
        ->assertOk()->assertJsonPath('status', 'present')->assertJsonPath('override.reason', 'Jeepney breakdown, has proof')
        ->assertJsonPath('override.by', $this->teacher->full_name);

    $log = AuditLog::where('action', 'attendance.status_overridden')->first();
    expect($log->meta)->toMatchArray(['from' => 'late', 'to' => 'present'])
        ->and(ActivityProgress::where('user_id', $this->student->id)->value('status'))->toBe('done');
    $this->actingAs(student())->patchJson("/api/v1/attendance-records/{$id}", ['status' => 'absent', 'reason' => 'nope'])->assertForbidden();
});

it('lets the teacher mark a student who could not check in', function () {
    $s = makeSession($this->teacher, $this->course);
    $this->actingAs($this->teacher)->postJson("/api/v1/attendance-sessions/{$s['id']}/records", [
        'user_id' => $this->student->id, 'status' => 'excused', 'reason' => 'Camera not working; seen in class',
    ])->assertCreated()->assertJsonPath('status', 'excused');

    $this->actingAs($this->teacher)->postJson("/api/v1/attendance-sessions/{$s['id']}/records", [
        'user_id' => student()->id, 'status' => 'present', 'reason' => 'Not in this class',
    ])->assertUnprocessable()->assertJsonValidationErrors('user_id');
});

it('marks students without a check-in absent once the session closes, and undoes it on reopening', function () {
    $s = makeSession($this->teacher, $this->course);
    $absent = student();
    enrol($this->course, $absent);
    checkIn($this->student, $s['id'])->assertCreated();
    $service = app(AttendanceService::class);

    $this->travel(61)->minutes();
    expect($service->finalizeDue())->toBe(0); // waits for in-flight capture tokens
    $this->travel(config('lms.attendance.token_ttl_minutes'))->minutes();
    expect($service->finalizeDue())->toBe(1)->and($service->finalizeDue())->toBe(0);

    expect(AttendanceRecord::where('user_id', $absent->id)->value('status'))->toBe('absent')
        ->and(AttendanceRecord::where('user_id', $this->student->id)->value('status'))->toBe('present')
        ->and(ActivityProgress::where('user_id', $absent->id)->value('status'))->toBe('missed');

    $roster = $this->actingAs($this->teacher)->getJson("/api/v1/attendance-sessions/{$s['id']}/records")->assertOk();
    expect($roster->json('summary'))->toMatchArray(['students' => 2, 'present' => 1, 'absent' => 1, 'pending' => 0]);

    // Teacher extends the window: the automatic absence goes away so the student can still check in.
    $this->actingAs($this->teacher)->patchJson("/api/v1/attendance-sessions/{$s['id']}", ['closes_at' => now()->addMinutes(30)->toIso8601String()])
        ->assertOk()->assertJsonPath('data.state', 'open');
    expect(AttendanceRecord::where('user_id', $absent->id)->exists())->toBeFalse();
    checkIn($absent, $s['id'])->assertCreated()->assertJsonPath('status', 'late');
});

it('re-grades check-ins when the late threshold moves, but keeps overrides', function () {
    $s = makeSession($this->teacher, $this->course);
    $other = student();
    enrol($this->course, $other);
    $this->travel(15)->minutes();
    checkIn($this->student, $s['id'])->assertJsonPath('status', 'late');
    $otherId = checkIn($other, $s['id'])->json('id');
    $this->actingAs($this->teacher)->patchJson("/api/v1/attendance-records/{$otherId}", ['status' => 'absent', 'reason' => 'Not actually in the room']);

    $this->actingAs($this->teacher)->patchJson("/api/v1/attendance-sessions/{$s['id']}", ['late_after' => now()->addMinutes(5)->toIso8601String()])->assertOk();

    expect(AttendanceRecord::where('user_id', $this->student->id)->value('status'))->toBe('present')
        ->and(AttendanceRecord::find($otherId)->status)->toBe('absent');
});

it('deletes photos after the retention period but keeps the records', function () {
    $s = makeSession($this->teacher, $this->course);
    checkIn($this->student, $s['id'])->assertCreated();
    $record = AttendanceRecord::first();
    $path = $record->photo_path;
    $service = app(AttendanceService::class);

    $this->travel(config('lms.attendance.photo_retention_days') - 1)->days();
    expect($service->purgePhotos())->toBe(0);
    $this->travel(2)->days();
    expect($service->purgePhotos())->toBe(1);

    Storage::disk('local')->assertMissing($path);
    $record->refresh();
    expect($record->photo_path)->toBeNull()->and($record->photo_purged_at)->not->toBeNull()->and($record->status)->toBe('present');
});

it('cannot delete a session once attendance exists', function () {
    $s = makeSession($this->teacher, $this->course);
    $empty = makeSession($this->teacher, $this->course, ['title' => 'Mistake']);
    checkIn($this->student, $s['id']);

    $this->actingAs($this->teacher)->deleteJson("/api/v1/attendance-sessions/{$s['id']}")->assertUnprocessable();
    $this->actingAs($this->teacher)->deleteJson("/api/v1/attendance-sessions/{$empty['id']}")->assertNoContent();
    expect(AttendanceSession::find($empty['id']))->toBeNull();
});

it('lists sessions with the student\'s own record and teacher counts', function () {
    $s = makeSession($this->teacher, $this->course);
    checkIn($this->student, $s['id']);

    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/attendance-sessions")->assertOk()
        ->assertJsonPath('data.0.my_record.status', 'present')->assertJsonPath('data.0.can.check_in', true)
        ->assertJsonMissingPath('data.0.counts')->assertJsonMissingPath('data.0.my_record.ip');
    $this->actingAs($this->teacher)->getJson("/api/v1/courses/{$this->course->id}/attendance-sessions")->assertOk()
        ->assertJsonPath('data.0.counts.present', 1)->assertJsonMissingPath('data.0.my_record');
    $this->actingAs(student())->getJson("/api/v1/courses/{$this->course->id}/attendance-sessions")->assertForbidden();
});
