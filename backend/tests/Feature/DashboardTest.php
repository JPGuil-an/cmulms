<?php

use App\Models\Activity;

beforeEach(function () {
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher, ['code' => 'IT 221']);
    $this->student = student();
    enrol($this->course, $this->student);
});

function reading($course, string $title, $due, array $extra = []): Activity
{
    return Activity::create(['course_id' => $course->id, 'type' => 'reading', 'title' => $title, 'due_at' => $due, ...$extra]);
}

it('groups to-dos into overdue, due soon, upcoming and completed using the server clock', function () {
    $overdue = reading($this->course, 'Overdue', now()->subHour());
    $soon = reading($this->course, 'Soon', now()->addHours(20));
    $later = reading($this->course, 'Later', now()->addDays(10));
    $noDue = reading($this->course, 'No due date', null);
    $done = reading($this->course, 'Done', now()->addDays(2));
    $this->actingAs($this->student)->postJson("/api/v1/activities/{$done->id}/progress", ['status' => 'done'])->assertOk();

    $res = $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertOk();

    expect($res->json('role'))->toBe('student')
        ->and($res->json('server_now'))->not->toBeNull()
        ->and(collect($res->json('groups.overdue'))->pluck('title')->all())->toBe(['Overdue'])
        ->and(collect($res->json('groups.due_soon'))->pluck('title')->all())->toBe(['Soon'])
        ->and(collect($res->json('groups.upcoming'))->pluck('title')->all())->toBe(['Later', 'No due date'])
        ->and(collect($res->json('groups.completed'))->pluck('title')->all())->toBe(['Done'])
        ->and($res->json('groups.overdue.0.status'))->toBe('missed')
        ->and($res->json('groups.completed.0.status'))->toBe('done')
        ->and($res->json('counts'))->toBe(['overdue' => 1, 'due_soon' => 1, 'upcoming' => 2, 'completed' => 1]);

    $remaining = $res->json('groups.due_soon.0.seconds_remaining');
    expect($remaining)->toBeGreaterThan(20 * 3600 - 5)->toBeLessThanOrEqual(20 * 3600);
});

it('moves items between groups as server time passes', function () {
    reading($this->course, 'Chapter 1', now()->addDays(5));
    $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertJsonCount(1, 'groups.upcoming');

    $this->travel(4)->days();
    $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertJsonCount(1, 'groups.due_soon');

    $this->travel(2)->days();
    $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertJsonCount(1, 'groups.overdue');
});

it('only shows activities from active enrollments and visible items', function () {
    reading($this->course, 'Visible', now()->addDay());
    reading($this->course, 'Not yet visible', now()->addDays(3), ['visible_at' => now()->addDay()]);
    $other = courseFor(teacher());
    reading($other, 'Other course', now()->addDay());
    $dropped = courseFor(teacher());
    $dropped->enrollments()->create(['user_id' => $this->student->id, 'status' => 'dropped']);
    reading($dropped, 'Dropped course', now()->addDay());

    $res = $this->actingAs($this->student)->getJson('/api/v1/me/dashboard');
    $all = collect($res->json('groups'))->flatten(1)->pluck('title')->all();
    expect($all)->toBe(['Visible']);
});

it('marks a reading done after the due date as late, with server timestamps', function () {
    $a = reading($this->course, 'Late one', now()->subMinute());

    $this->actingAs($this->student)->postJson("/api/v1/activities/{$a->id}/progress",
        ['status' => 'done', 'completed_at' => '2020-01-01T00:00:00Z'])
        ->assertOk()->assertJsonPath('status', 'late');

    $p = $a->progress()->first();
    expect($p->completed_at->diffInSeconds(now(), true))->toBeLessThan(5);
    $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertJsonPath('groups.completed.0.status', 'late');
});

it('lets the student undo a completion', function () {
    $a = reading($this->course, 'Undo me', now()->addDay());
    $this->actingAs($this->student)->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'done'])->assertJsonPath('status', 'done');
    $this->actingAs($this->student)->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'not_started'])->assertJsonPath('status', 'not_started');
    $this->actingAs($this->student)->getJson('/api/v1/me/dashboard')->assertJsonCount(1, 'groups.due_soon');
});

it('refuses progress from teachers, outsiders, on hidden items, or on server-graded types', function () {
    $a = reading($this->course, 'R', now()->addDay());
    $this->actingAs($this->teacher)->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'done'])->assertForbidden();
    $this->actingAs(student())->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'done'])->assertForbidden();

    $hidden = reading($this->course, 'Hidden', now()->addDays(2), ['visible_at' => now()->addDay()]);
    $this->actingAs($this->student)->postJson("/api/v1/activities/{$hidden->id}/progress", ['status' => 'done'])->assertForbidden();

    $quiz = Activity::create(['course_id' => $this->course->id, 'type' => 'quiz', 'title' => 'Quiz 1', 'due_at' => now()->addDay()]);
    $this->actingAs($this->student)->postJson("/api/v1/activities/{$quiz->id}/progress", ['status' => 'done'])->assertForbidden();

    $this->actingAs($this->student)->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'late'])->assertUnprocessable();
});

it('gives teachers completion counts', function () {
    $a = reading($this->course, 'Chapter 1', now()->addDay());
    $s2 = student();
    enrol($this->course, $s2);
    $this->actingAs($this->student)->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'done']);

    $res = $this->actingAs($this->teacher)->getJson('/api/v1/me/dashboard')->assertOk();
    expect($res->json('role'))->toBe('teacher')
        ->and($res->json('activities.0.completed_count'))->toBe(1)
        ->and($res->json('activities.0.students_count'))->toBe(2);

    $this->actingAs($this->teacher)->getJson("/api/v1/courses/{$this->course->id}/activities")
        ->assertOk()->assertJsonPath('data.0.completed_count', 1)->assertJsonStructure(['server_now']);
});

it('lists course activities for students with their own status only', function () {
    $a = reading($this->course, 'Chapter 1', now()->addDay());
    $this->actingAs($this->student)->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'in_progress']);

    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/activities")
        ->assertOk()->assertJsonPath('data.0.my_status', 'in_progress')->assertJsonMissingPath('data.0.completed_count');
    $this->actingAs(student())->getJson("/api/v1/courses/{$this->course->id}/activities")->assertForbidden();
});
