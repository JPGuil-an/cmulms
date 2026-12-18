<?php

use App\Models\Course;
use App\Models\Term;
use App\Models\User;

it('generates teachers, students and courses with working credentials', function () {
    Term::create(['name' => 'Now', 'school_year' => '2026-2027', 'semester' => '2nd', 'is_current' => true]);
    $out = 'storage/framework/testing/demo-credentials.csv';
    $this->artisan('lms:demo-data', ['--teachers' => 2, '--students' => 12, '--output' => $out])->assertSuccessful();

    expect(User::where('id_number', 'like', 'T-10%')->count())->toBe(2)
        ->and(User::where('id_number', 'like', '2026-1%')->count())->toBe(12)
        ->and(Course::count())->toBe(4);
    $course = Course::where('code', 'IT 101')->first();
    expect($course->activeStudents()->count())->toBeGreaterThan(0);

    $rows = array_map(fn ($l) => str_getcsv($l, ',', '"', ''), file(base_path($out), FILE_IGNORE_NEW_LINES));
    $student = collect($rows)->firstWhere(1, '2026-10001');
    expect($student[4])->toHaveLength(10);
    $this->postJson('/api/v1/auth/login', ['id_number' => '2026-10001', 'password' => $student[4]])->assertOk();

    // Running again keeps the same people and course count.
    $this->artisan('lms:demo-data', ['--teachers' => 2, '--students' => 12, '--output' => $out])->assertSuccessful();
    expect(User::count())->toBe(14)->and(Course::count())->toBe(4);
    @unlink(base_path($out));
});

it('refuses to run in production', function () {
    app()->detectEnvironment(fn () => 'production');
    $this->artisan('lms:demo-data')->assertFailed();
});
