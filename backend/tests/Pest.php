<?php

use App\Enums\Role;
use App\Models\Course;
use App\Models\QuestionPool;
use App\Models\Quiz;
use App\Models\User;
use App\Services\QuestionBank;
use App\Services\QuizService;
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

/** A pool with $n single-answer questions; option index 0 is correct (shuffled per attempt). */
function poolWith(Course $course, int $n, string $name = 'Pool', float $points = 1): QuestionPool
{
    $pool = $course->pools()->create(['name' => $name]);
    $bank = app(QuestionBank::class);
    for ($i = 1; $i <= $n; $i++) {
        $bank->create($pool, ['type' => 'single', 'body' => "{$name} question {$i}", 'points' => $points, 'options' => [
            ['body' => "Right {$i}", 'is_correct' => true], ['body' => "Wrong {$i}a", 'is_correct' => false],
            ['body' => "Wrong {$i}b", 'is_correct' => false], ['body' => "Wrong {$i}c", 'is_correct' => false],
        ]]);
    }

    return $pool;
}

/** A published quiz drawing $pick questions from each given pool. */
function publishedQuiz(Course $course, array $pools, array $attrs = []): Quiz
{
    return app(QuizService::class)->create($course, $course->teacher, [
        'title' => 'Quiz 1', 'opens_at' => now()->subHour(), 'closes_at' => now()->addDay(),
        'time_limit_minutes' => 30, 'max_attempts' => 3, 'is_published' => true,
        'rules' => array_map(fn ($p) => ['pool_id' => $p[0]->id, 'pick_count' => $p[1]], $pools),
        ...$attrs,
    ]);
}
