<?php

use App\Enums\Role;
use App\Models\Course;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

pest()->extend(TestCase::class)
    ->use(RefreshDatabase::class)
    ->in('Feature');

function admin(array $attrs = []): User
{
    return User::factory()->create(['role' => Role::Admin, ...$attrs]);
}

function teacher(array $attrs = []): User
{
    return User::factory()->create(['role' => Role::Teacher, ...$attrs]);
}

function student(array $attrs = []): User
{
    return User::factory()->create(['role' => Role::Student, ...$attrs]);
}

function courseFor(User $teacher, array $attrs = []): Course
{
    return Course::factory()->create(['teacher_id' => $teacher->id, ...$attrs]);
}

function enrol(Course $course, User ...$students): void
{
    foreach ($students as $s) {
        $course->enrollments()->create(['user_id' => $s->id, 'status' => 'active']);
    }
}
