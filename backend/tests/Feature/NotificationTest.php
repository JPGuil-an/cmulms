<?php

use App\Models\Activity;
use App\Models\Post;

beforeEach(function () {
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher, ['code' => 'IT 221']);
    $this->student = student();
    $this->dropped = student();
    enrol($this->course, $this->student);
    $this->course->enrollments()->create(['user_id' => $this->dropped->id, 'status' => 'dropped']);
});

it('notifies active students of a new announcement (queue runs synchronously in tests)', function () {
    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/posts",
        ['type' => 'announcement', 'title' => 'No class Friday'])->assertCreated();

    $res = $this->actingAs($this->student)->getJson('/api/v1/me/notifications')->assertOk();
    expect($res->json('meta.unread_count'))->toBe(1)
        ->and($res->json('data.0.type'))->toBe('course.announcement')
        ->and($res->json('data.0.data.title'))->toBe('New announcement: No class Friday')
        ->and($res->json('data.0.data.course_code'))->toBe('IT 221');

    expect($this->dropped->notifications()->count())->toBe(0)
        ->and($this->teacher->notifications()->count())->toBe(0);
});

it('notifies about a new reading as an activity', function () {
    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/posts",
        ['type' => 'material', 'title' => 'Chapter 3', 'to_read' => true, 'due_at' => now()->addDays(4)])->assertCreated();

    expect($this->student->notifications()->first()->type)->toBe('course.activity');
});

it('waits for the publish time before notifying about scheduled posts, and notifies once', function () {
    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/posts",
        ['type' => 'announcement', 'title' => 'Later', 'publish_at' => now()->addMinutes(30)])->assertCreated();

    $this->artisan('lms:publish-scheduled-posts')->assertSuccessful();
    expect($this->student->notifications()->count())->toBe(0);

    $this->travel(31)->minutes();
    $this->artisan('lms:publish-scheduled-posts')->assertSuccessful();
    $this->artisan('lms:publish-scheduled-posts')->assertSuccessful();
    expect($this->student->notifications()->count())->toBe(1)
        ->and(Post::first()->notified_at)->not->toBeNull();
});

it('sends one deadline reminder to students who have not finished', function () {
    $done = student();
    enrol($this->course, $done);
    $a = Activity::create(['course_id' => $this->course->id, 'type' => 'reading', 'title' => 'Ch 1', 'due_at' => now()->addHours(5)]);
    Activity::create(['course_id' => $this->course->id, 'type' => 'reading', 'title' => 'Far away', 'due_at' => now()->addDays(5)]);
    $this->actingAs($done)->postJson("/api/v1/activities/{$a->id}/progress", ['status' => 'done']);

    $this->artisan('lms:deadline-reminders')->assertSuccessful();
    $this->artisan('lms:deadline-reminders')->assertSuccessful();

    expect($this->student->notifications()->where('type', 'course.deadline')->count())->toBe(1)
        ->and($done->notifications()->count())->toBe(0);
});

it('marks notifications read, one or all, only for the owner', function () {
    foreach (['A', 'B'] as $t) {
        $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/posts", ['type' => 'announcement', 'title' => $t]);
    }
    $id = $this->student->notifications()->first()->id;

    $this->actingAs(student())->postJson("/api/v1/me/notifications/{$id}/read")->assertNotFound();
    $this->actingAs($this->student)->postJson("/api/v1/me/notifications/{$id}/read")->assertOk()->assertJsonPath('unread_count', 1);
    $this->actingAs($this->student)->getJson('/api/v1/me/notifications?unread=1')->assertJsonCount(1, 'data');
    $this->actingAs($this->student)->postJson('/api/v1/me/notifications/read-all')->assertOk()->assertJsonPath('unread_count', 0);
});
