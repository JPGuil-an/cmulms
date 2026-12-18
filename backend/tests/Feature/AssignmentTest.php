<?php

use App\Models\AuditLog;
use App\Models\Submission;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('local');
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher);
    $this->student = student();
    enrol($this->course, $this->student);
});

function makeAssignment($test, array $attrs = []): array
{
    return $test->actingAs($test->teacher)->postJson("/api/v1/courses/{$test->course->id}/assignments", [
        'title' => 'Lab 1: ER diagram', 'instructions' => 'Draw it.', 'max_points' => 50,
        'due_at' => now()->addDay()->toIso8601String(), 'is_published' => true, ...$attrs,
    ])->assertCreated()->json();
}

function pdf(string $name = 'lab1.pdf'): UploadedFile
{
    return UploadedFile::fake()->create($name, 120, 'application/pdf');
}

it('lets a teacher create and publish an assignment that shows on the student dashboard', function () {
    $a = makeAssignment($this);
    expect($a['is_published'])->toBeTrue()->and($a['late_policy']['accept_late'])->toBeTrue();

    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/assignments")
        ->assertOk()->assertJsonPath('data.0.title', 'Lab 1: ER diagram')->assertJsonPath('data.0.my_submission', null);
    $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertOk()
        ->assertJsonFragment(['title' => 'Lab 1: ER diagram']);
});

it('hides drafts from students and blocks outsiders', function () {
    $a = makeAssignment($this, ['is_published' => false]);
    $this->actingAs($this->student)->getJson("/api/v1/assignments/{$a['id']}")->assertForbidden();
    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/assignments")->assertJsonCount(0, 'data');

    $published = makeAssignment($this);
    $outsider = student();
    $this->actingAs($outsider)->getJson("/api/v1/assignments/{$published['id']}")->assertForbidden();
    $this->actingAs($outsider)->post("/api/v1/assignments/{$published['id']}/submission", ['files' => [pdf()]], ['Accept' => 'application/json'])->assertForbidden();
    $this->actingAs(teacher())->getJson("/api/v1/assignments/{$published['id']}/submissions")->assertForbidden();
});

it('stamps the submission with server time and stores files privately', function () {
    $a = makeAssignment($this);
    $res = $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission",
        ['files' => [pdf()], 'text' => 'See attached.', 'submitted_at' => '2020-01-01T00:00:00Z'], ['Accept' => 'application/json'])
        ->assertOk()->assertJsonPath('is_late', false)->assertJsonPath('version', 1);

    $sub = Submission::first();
    expect($sub->submitted_at->diffInSeconds(now()))->toBeLessThan(5);
    $file = $sub->files()->first();
    Storage::disk('local')->assertExists($file->path);
    expect($file->path)->not->toContain('lab1'); // random stored name

    // The owner and the teacher can download; another student cannot.
    $url = $res->json('files.0.url');
    $this->actingAs($this->student)->get($url)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
    $this->actingAs($this->teacher)->get($url)->assertOk();
    $other = student();
    enrol($this->course, $other);
    $this->actingAs($other)->get($url)->assertForbidden();
});

it('rejects disallowed file types and empty submissions', function () {
    $a = makeAssignment($this);
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission",
        ['files' => [UploadedFile::fake()->create('run.exe', 10)]], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonValidationErrors('files.0');
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission", [], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonValidationErrors('files');
    expect(Submission::count())->toBe(0);
});

it('replaces files on resubmit and blocks resubmission when not allowed', function () {
    $a = makeAssignment($this);
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission", ['files' => [pdf('v1.pdf')]], ['Accept' => 'application/json'])->assertOk();
    $old = Submission::first()->files()->first()->path;
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission", ['files' => [pdf('v2.pdf')]], ['Accept' => 'application/json'])
        ->assertOk()->assertJsonPath('version', 2)->assertJsonPath('files.0.name', 'v2.pdf')->assertJsonCount(1, 'files');
    Storage::disk('local')->assertMissing($old);

    $once = makeAssignment($this, ['allow_resubmit' => false]);
    $this->actingAs($this->student)->post("/api/v1/assignments/{$once['id']}/submission", ['files' => [pdf()]], ['Accept' => 'application/json'])->assertOk();
    $this->actingAs($this->student)->post("/api/v1/assignments/{$once['id']}/submission", ['files' => [pdf()]], ['Accept' => 'application/json'])
        ->assertUnprocessable();
});

it('applies the late policy: penalty per started day and a hard close', function () {
    $a = makeAssignment($this, ['due_at' => now()->addHour()->toIso8601String(),
        'late_policy' => ['accept_late' => true, 'penalty_per_day' => 10, 'max_late_days' => 2]]);

    $this->travel(1)->days(); // 23 hours late: day 1
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission", ['files' => [pdf()]], ['Accept' => 'application/json'])
        ->assertOk()->assertJsonPath('is_late', true)->assertJsonPath('late_days', 1)->assertJsonPath('penalty_percent', 10);

    // Graded 40/50 with 10% off: final 36.
    $this->actingAs($this->teacher)->putJson("/api/v1/assignments/{$a['id']}/grades/{$this->student->id}", ['score' => 40, 'feedback' => 'Good'])
        ->assertOk()->assertJsonPath('score', 40)->assertJsonPath('final_score', 36);

    $this->travel(2)->days(); // past the 2 late days
    $late = student();
    enrol($this->course, $late);
    $this->actingAs($late)->post("/api/v1/assignments/{$a['id']}/submission", ['files' => [pdf()]], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonPath('errors.files.0', 'Submissions for this assignment are closed.');

    $strict = makeAssignment($this, ['due_at' => now()->subMinute()->toIso8601String(), 'late_policy' => ['accept_late' => false]]);
    $this->actingAs($this->student)->post("/api/v1/assignments/{$strict['id']}/submission", ['files' => [pdf()]], ['Accept' => 'application/json'])
        ->assertUnprocessable();
});

it('lets the teacher grade, override the penalty, and audits each change', function () {
    $a = makeAssignment($this);
    $url = "/api/v1/assignments/{$a['id']}/grades/{$this->student->id}";
    $this->actingAs($this->teacher)->putJson($url, ['score' => 60])->assertUnprocessable(); // over max_points
    $this->actingAs($this->teacher)->putJson($url, ['score' => 45, 'feedback' => 'Missing cardinality'])->assertOk()
        ->assertJsonPath('final_score', 45)->assertJsonPath('submitted_at', null);
    $this->actingAs($this->teacher)->putJson($url, ['score' => 45, 'penalty_percent' => 20])->assertOk()->assertJsonPath('final_score', 36);

    $logs = AuditLog::where('action', 'grade.changed')->get();
    expect($logs)->toHaveCount(2)
        ->and($logs[1]->meta['before']['final_score'])->toEqual(45)
        ->and($logs[1]->meta['after']['final_score'])->toEqual(36);

    // Graded work cannot be silently replaced by the student.
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission", ['files' => [pdf()]], ['Accept' => 'application/json'])
        ->assertUnprocessable();
    // The student was notified and sees the grade and feedback.
    expect($this->student->notifications()->where('type', 'course.grade')->first()->data['title'])->toBe('Graded: Lab 1: ER diagram');
    $this->actingAs($this->student)->getJson("/api/v1/assignments/{$a['id']}")->assertJsonPath('data.my_submission.final_score', 36)
        ->assertJsonPath('data.my_submission.feedback', 'Missing cardinality');

    // Students can never grade.
    $this->actingAs($this->student)->putJson($url, ['score' => 50])->assertForbidden();
});

it('lists every student for grading, with or without a submission', function () {
    $a = makeAssignment($this);
    $other = student();
    enrol($this->course, $other);
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission", ['text' => 'My answer'], ['Accept' => 'application/json'])->assertOk();

    $rows = $this->actingAs($this->teacher)->getJson("/api/v1/assignments/{$a['id']}/submissions")->assertOk()->json('data');
    expect($rows)->toHaveCount(2)
        ->and(collect($rows)->firstWhere('student.id', $this->student->id)['submission']['text'])->toBe('My answer')
        ->and(collect($rows)->firstWhere('student.id', $other->id)['submission'])->toBeNull();
});

it('refuses to delete or unpublish once students have submitted', function () {
    $a = makeAssignment($this);
    $this->actingAs($this->student)->post("/api/v1/assignments/{$a['id']}/submission", ['text' => 'x'], ['Accept' => 'application/json'])->assertOk();
    $this->actingAs($this->teacher)->deleteJson("/api/v1/assignments/{$a['id']}")->assertUnprocessable();
    $this->actingAs($this->teacher)->patchJson("/api/v1/assignments/{$a['id']}", ['is_published' => false])->assertUnprocessable();

    $empty = makeAssignment($this);
    $this->actingAs($this->teacher)->deleteJson("/api/v1/assignments/{$empty['id']}")->assertNoContent();
});
