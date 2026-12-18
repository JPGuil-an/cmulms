<?php

use App\Models\Post;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher);
    $this->student = student();
    enrol($this->course, $this->student);
});

function makePost($t, $course, array $data = []): array
{
    return test()->actingAs($t)->postJson("/api/v1/courses/{$course->id}/posts", [
        'type' => 'announcement', 'title' => 'Hello class', 'body' => 'Body text', ...$data,
    ])->assertCreated()->json();
}

it('lets a course teacher post and an enrolled student read the stream', function () {
    makePost($this->teacher, $this->course);

    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/posts")
        ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Hello class')
        ->assertJsonPath('data.0.can.update', false);
});

it('forbids students and other teachers from posting', function () {
    $this->actingAs($this->student)->postJson("/api/v1/courses/{$this->course->id}/posts", ['type' => 'announcement', 'title' => 'x'])
        ->assertForbidden();
    $this->actingAs(teacher())->postJson("/api/v1/courses/{$this->course->id}/posts", ['type' => 'announcement', 'title' => 'x'])
        ->assertForbidden();
});

it('hides the stream from students who are not enrolled', function () {
    $post = makePost($this->teacher, $this->course);
    $outsider = student();

    $this->actingAs($outsider)->getJson("/api/v1/courses/{$this->course->id}/posts")->assertForbidden();
    $this->actingAs($outsider)->getJson("/api/v1/posts/{$post['id']}")->assertForbidden();
    $this->actingAs($outsider)->getJson("/api/v1/posts/{$post['id']}/comments")->assertForbidden();
});

it('orders pinned posts first, then newest', function () {
    $this->travelTo(now()->subHours(3));
    makePost($this->teacher, $this->course, ['title' => 'Old pinned', 'is_pinned' => true]);
    $this->travelBack();
    $this->travelTo(now()->subHours(2));
    makePost($this->teacher, $this->course, ['title' => 'Older']);
    $this->travelBack();
    makePost($this->teacher, $this->course, ['title' => 'Newest']);

    $titles = collect($this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/posts")->json('data'))->pluck('title');
    expect($titles->all())->toBe(['Old pinned', 'Newest', 'Older']);
});

it('keeps scheduled posts hidden from students until publish time', function () {
    $post = makePost($this->teacher, $this->course, ['publish_at' => now()->addHour()->toIso8601String()]);
    expect($post['is_scheduled'])->toBeTrue();

    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/posts")->assertJsonCount(0, 'data');
    $this->actingAs($this->student)->getJson("/api/v1/posts/{$post['id']}")->assertForbidden();
    $this->actingAs($this->teacher)->getJson("/api/v1/courses/{$this->course->id}/posts")->assertJsonCount(1, 'data');

    $this->travel(61)->minutes();
    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/posts")->assertJsonCount(1, 'data');
});

it('updates pinning and deletes posts (teacher only)', function () {
    $post = makePost($this->teacher, $this->course);

    $this->actingAs($this->student)->patchJson("/api/v1/posts/{$post['id']}", ['is_pinned' => true])->assertForbidden();
    $this->actingAs($this->teacher)->patchJson("/api/v1/posts/{$post['id']}", ['is_pinned' => true])
        ->assertOk()->assertJsonPath('is_pinned', true);
    $this->actingAs($this->student)->deleteJson("/api/v1/posts/{$post['id']}")->assertForbidden();
    $this->actingAs($this->teacher)->deleteJson("/api/v1/posts/{$post['id']}")->assertNoContent();
    expect(Post::withTrashed()->find($post['id'])->trashed())->toBeTrue();
});

it('lets co-teachers manage posts', function () {
    $co = teacher();
    $this->course->coTeachers()->attach($co);
    makePost($co, $this->course);
    expect(Post::count())->toBe(1);
});

it('validates the "to read" material rules', function () {
    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/posts",
        ['type' => 'announcement', 'title' => 'x', 'to_read' => true, 'due_at' => now()->addDay()])
        ->assertUnprocessable()->assertJsonValidationErrors('to_read');
    $this->actingAs($this->teacher)->postJson("/api/v1/courses/{$this->course->id}/posts",
        ['type' => 'material', 'title' => 'x', 'to_read' => true])
        ->assertUnprocessable()->assertJsonValidationErrors('due_at');
});

it('creates, updates and removes the reading activity of a material', function () {
    $due = now()->addDays(2)->startOfMinute();
    $post = makePost($this->teacher, $this->course, ['type' => 'material', 'to_read' => true, 'due_at' => $due->toIso8601String(), 'points' => 5]);
    expect($post['activity']['type'])->toBe('reading')
        ->and($post['activity']['due_at'])->toBe($due->toIso8601String());

    $newDue = $due->copy()->addDay();
    $this->actingAs($this->teacher)->patchJson("/api/v1/posts/{$post['id']}", ['title' => 'Renamed', 'due_at' => $newDue->toIso8601String()])
        ->assertOk()->assertJsonPath('activity.title', 'Renamed')->assertJsonPath('activity.due_at', $newDue->toIso8601String());

    $this->actingAs($this->teacher)->patchJson("/api/v1/posts/{$post['id']}", ['to_read' => false])
        ->assertOk()->assertJsonPath('activity', null);
    $this->actingAs($this->student)->getJson("/api/v1/courses/{$this->course->id}/activities")->assertJsonCount(0, 'data');
});

it('uploads private file attachments and serves them only to course members', function () {
    Storage::fake('local');
    $post = makePost($this->teacher, $this->course);

    $att = $this->actingAs($this->teacher)->post("/api/v1/posts/{$post['id']}/attachments",
        ['file' => UploadedFile::fake()->create('notes.pdf', 120, 'application/pdf')], ['Accept' => 'application/json'])
        ->assertCreated()->assertJsonPath('name', 'notes.pdf')->json();
    expect($att['url'])->toBe("/api/v1/attachments/{$att['id']}/download");

    $this->actingAs($this->student)->get("/api/v1/attachments/{$att['id']}/download")->assertOk()
        ->assertHeader('content-disposition');
    $this->actingAs(student())->getJson("/api/v1/attachments/{$att['id']}/download")->assertForbidden();
    $this->actingAs($this->student)->post("/api/v1/posts/{$post['id']}/attachments",
        ['file' => UploadedFile::fake()->create('x.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])->assertForbidden();

    $this->actingAs($this->teacher)->deleteJson("/api/v1/attachments/{$att['id']}")->assertNoContent();
    expect(Storage::disk('local')->allFiles())->toBeEmpty();
});

it('rejects disallowed file types and non-http links', function () {
    Storage::fake('local');
    $post = makePost($this->teacher, $this->course);

    $this->actingAs($this->teacher)->post("/api/v1/posts/{$post['id']}/attachments",
        ['file' => UploadedFile::fake()->create('run.exe', 10, 'application/x-msdownload')], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonValidationErrors('file');
    $this->actingAs($this->teacher)->postJson("/api/v1/posts/{$post['id']}/attachments", ['url' => 'javascript:alert(1)'])
        ->assertUnprocessable()->assertJsonValidationErrors('url');
    $this->actingAs($this->teacher)->postJson("/api/v1/posts/{$post['id']}/attachments", ['url' => 'https://example.com/slides', 'name' => 'Slides'])
        ->assertCreated()->assertJsonPath('kind', 'link')->assertJsonPath('url', 'https://example.com/slides');
});

it('allows comments only when enabled, and lets authors or teachers delete them', function () {
    $post = makePost($this->teacher, $this->course);

    $c = $this->actingAs($this->student)->postJson("/api/v1/posts/{$post['id']}/comments", ['body' => 'Thank you!'])
        ->assertCreated()->assertJsonPath('can.delete', true)->json();
    $other = student();
    enrol($this->course, $other);
    $this->actingAs($other)->getJson("/api/v1/posts/{$post['id']}/comments")->assertOk()->assertJsonPath('data.0.can.delete', false);
    $this->actingAs($other)->deleteJson("/api/v1/comments/{$c['id']}")->assertForbidden();
    $this->actingAs($this->teacher)->deleteJson("/api/v1/comments/{$c['id']}")->assertNoContent();

    $this->actingAs($this->teacher)->patchJson("/api/v1/posts/{$post['id']}", ['comments_enabled' => false])->assertOk();
    $this->actingAs($this->student)->postJson("/api/v1/posts/{$post['id']}/comments", ['body' => 'Hi'])->assertForbidden();
});

it('stores client times with an offset as UTC (Manila 17:00 is 09:00 UTC)', function () {
    $post = makePost($this->teacher, $this->course, ['type' => 'material', 'to_read' => true,
        'publish_at' => '2027-02-01T08:00:00+08:00', 'due_at' => '2027-02-03T17:00:00+08:00']);

    expect($post['publish_at'])->toBe('2027-02-01T00:00:00+00:00')
        ->and($post['activity']['due_at'])->toBe('2027-02-03T09:00:00+00:00');
    $this->assertDatabaseHas('activities', ['id' => $post['activity']['id'], 'due_at' => '2027-02-03 09:00:00']);
});
