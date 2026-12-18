<?php

use App\Models\Course;
use App\Models\Quiz;
use App\Models\User;

it('seeds students and an open quiz for the load test, and cleans up', function () {
    $this->artisan('lms:loadtest-seed', ['--students' => 5])->assertFailed(); // password required
    $this->artisan('lms:loadtest-seed', ['--students' => 5, '--password' => 'lt-secret-1'])->assertSuccessful();
    $this->artisan('lms:loadtest-seed', ['--students' => 5, '--password' => 'lt-secret-1'])->assertSuccessful(); // idempotent

    $course = Course::where('code', 'LOADTEST 101')->firstOrFail();
    expect($course->activeStudents()->count())->toBe(5)
        ->and(Quiz::where('course_id', $course->id)->count())->toBe(1)
        ->and(Quiz::where('course_id', $course->id)->first()->state())->toBe('open');

    // A seeded student can sign in and start straight away (privacy notice already acknowledged).
    $this->postJson('/api/v1/auth/login', ['id_number' => 'LT-0003', 'password' => 'lt-secret-1'])->assertOk();

    $this->artisan('lms:loadtest-seed', ['--cleanup' => true])->assertSuccessful();
    expect(User::withTrashed()->where('id_number', 'like', 'LT-%')->count())->toBe(0)
        ->and(Course::withTrashed()->where('code', 'LOADTEST 101')->exists())->toBeFalse();
});

it('refuses to seed load-test data in production', function () {
    app()->detectEnvironment(fn () => 'production');
    $this->artisan('lms:loadtest-seed', ['--password' => 'lt-secret-1'])->assertFailed();
    expect(User::where('id_number', 'like', 'LT-%')->count())->toBe(0);
});
