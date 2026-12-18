<?php

namespace App\Console\Commands;

use App\Enums\Role;
use App\Models\Course;
use App\Models\User;
use App\Services\QuestionBank;
use App\Services\QuizService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Creates (or removes) the data the k6 exam load test needs: a course, N students, a 30-question pool
 * and an open quiz. Refuses to run in production. See docs/LOAD_TEST.md.
 */
class LoadTestSeed extends Command
{
    protected $signature = 'lms:loadtest-seed {--students=300} {--password=} {--cleanup : Remove the load-test course and accounts}';

    protected $description = 'Create a course, students and a quiz for the k6 exam load test (not in production)';

    private const CODE = 'LOADTEST 101';

    public function handle(QuestionBank $bank, QuizService $quizzes): int
    {
        if (app()->environment('production')) {
            $this->error('Refusing to run in production.');

            return self::FAILURE;
        }
        if ($this->option('cleanup')) {
            Course::withTrashed()->where('code', self::CODE)->get()->each->forceDelete();
            $n = User::withTrashed()->where('id_number', 'like', 'LT-%')->forceDelete();
            $this->info("Removed the load-test course and {$n} account(s).");

            return self::SUCCESS;
        }
        $password = (string) $this->option('password');
        if (strlen($password) < 8) {
            $this->error('Give --password (8+ characters) for the load-test accounts; k6 needs the same value in LT_PASSWORD.');

            return self::FAILURE;
        }

        $n = max(1, (int) $this->option('students'));
        $teacher = User::updateOrCreate(['id_number' => 'LT-TEACHER'], ['first_name' => 'Load', 'last_name' => 'Teacher', 'full_name' => 'Load Teacher',
            'password' => Hash::make($password), 'role' => Role::Teacher, 'must_change_password' => false, 'is_active' => true,
            'privacy_ack_version' => config('privacy.version'), 'privacy_ack_at' => now()]);
        $course = Course::firstOrCreate(['code' => self::CODE], ['title' => 'Load test (delete after use)', 'teacher_id' => $teacher->id]);

        $hash = Hash::make($password);
        DB::transaction(function () use ($n, $hash, $course) {
            for ($i = 1; $i <= $n; $i++) {
                $u = User::updateOrCreate(['id_number' => sprintf('LT-%04d', $i)], ['first_name' => 'Load', 'last_name' => "Student {$i}",
                    'full_name' => "Load Student {$i}", 'password' => $hash, 'role' => Role::Student, 'must_change_password' => false,
                    'is_active' => true, 'locked_until' => null, 'privacy_ack_version' => config('privacy.version'), 'privacy_ack_at' => now()]);
                $course->enrollments()->updateOrCreate(['user_id' => $u->id], ['status' => 'active']);
            }
        });

        $pool = $course->pools()->firstOrCreate(['name' => 'Load test pool']);
        for ($i = $pool->questions()->count() + 1; $i <= 30; $i++) {
            $bank->create($pool, ['type' => 'single', 'body' => "Load test question {$i}", 'points' => 1, 'options' => [
                ['body' => 'Right', 'is_correct' => true], ['body' => 'Wrong A', 'is_correct' => false],
                ['body' => 'Wrong B', 'is_correct' => false], ['body' => 'Wrong C', 'is_correct' => false]]]);
        }

        $quiz = $course->quizzes()->where('title', 'Load test quiz')->first() ?? $quizzes->create($course, $teacher, [
            'title' => 'Load test quiz', 'opens_at' => now()->subMinute(), 'closes_at' => now()->addDays(2), 'time_limit_minutes' => 60,
            'max_attempts' => 20, 'is_published' => true, 'violation_policy' => 'log_only',
            'rules' => [['pool_id' => $pool->id, 'pick_count' => 30]],
        ]);

        $this->info("{$n} students (LT-0001 ...), course \"".self::CODE."\", quiz id {$quiz->id}.");
        $this->line("Run: k6 run -e BASE_URL=... -e QUIZ_ID={$quiz->id} -e LT_PASSWORD=... loadtest/exam.js");

        return self::SUCCESS;
    }
}
