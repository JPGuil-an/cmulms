<?php

it('hides courses from students who are not enrolled, even via the API (AC 2)', function () {
    $t = teacher();
    $course = courseFor($t);
    $outsider = student();

    $this->actingAs($outsider);
    $this->getJson("/api/v1/courses/{$course->id}")->assertForbidden();
    $this->getJson("/api/v1/courses/{$course->id}/roster")->assertForbidden();
    $this->patchJson("/api/v1/courses/{$course->id}", ['title' => 'x'])->assertForbidden();
    $this->getJson('/api/v1/courses')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/courses/999999')->assertNotFound();
});

it('lets enrolled students see their course but not manage it', function () {
    $course = courseFor(teacher());
    $s = student();
    enrol($course, $s);

    $this->actingAs($s);
    $this->getJson("/api/v1/courses/{$course->id}")->assertOk()->assertJsonPath('can.manage', false);
    $this->getJson('/api/v1/courses')->assertJsonCount(1, 'data');
    $this->getJson("/api/v1/courses/{$course->id}/roster")->assertForbidden();
    $this->postJson("/api/v1/courses/{$course->id}/enroll", ['user_ids' => [$s->id]])->assertForbidden();
});

it('revokes access when a student is dropped', function () {
    $t = teacher();
    $course = courseFor($t);
    $s = student();
    enrol($course, $s);

    $this->actingAs($t)->deleteJson("/api/v1/courses/{$course->id}/enrollments/{$s->id}")->assertOk();
    $this->actingAs($s)->getJson("/api/v1/courses/{$course->id}")->assertForbidden();
});

it('limits teachers to their own and co-taught courses', function () {
    $t1 = teacher();
    $t2 = teacher();
    $c1 = courseFor($t1);
    $c2 = courseFor($t2);

    $this->actingAs($t1);
    $this->getJson("/api/v1/courses/{$c2->id}")->assertForbidden();
    $this->getJson('/api/v1/courses')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $c1->id);

    $c2->coTeachers()->attach($t1->id);
    $this->getJson("/api/v1/courses/{$c2->id}/roster")->assertOk();
    // Co-teachers manage but do not own.
    $this->patchJson("/api/v1/courses/{$c2->id}", ['title' => 'Renamed'])->assertForbidden();
});

it('lets teachers create and update courses; students cannot create', function () {
    $t = teacher();
    $this->actingAs($t)->postJson('/api/v1/courses', ['code' => 'IT 101', 'title' => 'Intro'])
        ->assertCreated()->assertJsonPath('teacher.id', $t->id);

    $this->actingAs($t)->postJson('/api/v1/courses', ['code' => 'X', 'title' => 'Y', 'teacher_id' => teacher()->id])
        ->assertStatus(422)->assertJsonValidationErrors('teacher_id');

    $this->actingAs(student())->postJson('/api/v1/courses', ['code' => 'IT 102', 'title' => 'x'])->assertForbidden();
});

it('lets admins see and manage every course', function () {
    $c = courseFor(teacher());
    $this->actingAs(admin());
    $this->getJson("/api/v1/courses/{$c->id}/roster")->assertOk();
    $this->getJson('/api/v1/courses')->assertJsonCount(1, 'data');
});

it('blocks non-admins from admin and teacher-only endpoints', function () {
    $this->actingAs(student());
    $this->getJson('/api/v1/admin/users')->assertForbidden();
    $this->getJson('/api/v1/admin/audit-logs')->assertForbidden();
    $this->getJson('/api/v1/terms')->assertForbidden();

    $this->actingAs(teacher());
    $this->getJson('/api/v1/admin/users')->assertForbidden();
    $this->getJson('/api/v1/terms')->assertOk();
});
