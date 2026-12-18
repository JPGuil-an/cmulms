<?php

namespace App\Services;

use App\Jobs\ForceSubmitAttempt;
use App\Models\ActivityProgress;
use App\Models\Attempt;
use App\Models\AttemptAnswer;
use App\Models\AttemptAnswerChange;
use App\Models\AttemptEvent;
use App\Models\AttemptQuestion;
use App\Models\ConsentLog;
use App\Models\Enrollment;
use App\Models\Question;
use App\Models\Quiz;
use App\Models\QuizAttemptGrant;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The attempt lifecycle. The server owns time (started_at, ends_at, submitted_at), the attempt
 * count, the question draw and grading; the client only sends choices and events.
 */
class AttemptService
{
    /**
     * Start a new attempt or resume the one in progress. Resuming never uses up an attempt.
     * Runs in a transaction holding a lock on the student's enrollment row, so two parallel
     * "start" requests cannot both create an attempt; the unique (quiz, user, attempt_no) key
     * is the final guard.
     */
    public function startOrResume(Quiz $quiz, User $student, array $data, Request $request): array
    {
        if (empty($data['disclosure_accepted']) || ($data['disclosure_version'] ?? null) !== $quiz->disclosure_version) {
            throw ValidationException::withMessages(['disclosure_accepted' => 'You must read and accept the current disclosure before starting.']);
        }
        // The browser's user agent can be changed, so this is a convenience check, not a guarantee.
        if ($quiz->desktop_only && preg_match('/Mobi|Android|iPhone|iPad|iPod/i', (string) $request->userAgent())) {
            throw ValidationException::withMessages(['quiz' => 'This quiz must be taken on a desktop or laptop computer.']);
        }

        // Finish an expired attempt first so it does not block a new one.
        Attempt::where('quiz_id', $quiz->id)->where('user_id', $student->id)->where('status', 'in_progress')->get()
            ->each(fn (Attempt $a) => $a->isOverdue() && $this->finalize($a, 'auto_timeout'));

        try {
            [$attempt, $resumed] = DB::transaction(function () use ($quiz, $student, $data, $request) {
                Enrollment::where('course_id', $quiz->course_id)->where('user_id', $student->id)->lockForUpdate()->first();

                $existing = Attempt::where('quiz_id', $quiz->id)->where('user_id', $student->id)
                    ->where('status', 'in_progress')->first();
                if ($existing) {
                    return [$existing, true];
                }

                if ($quiz->state() !== 'open') {
                    throw ValidationException::withMessages(['quiz' => $quiz->state() === 'upcoming' ? 'This quiz is not open yet.' : 'This quiz is closed.']);
                }
                $used = Attempt::where('quiz_id', $quiz->id)->where('user_id', $student->id)->count();
                $allowed = $quiz->attemptsAllowedFor($student);
                if ($used >= $allowed) {
                    throw ValidationException::withMessages(['quiz' => "You have used all {$allowed} attempt(s) for this quiz."]);
                }

                return [$this->create($quiz, $student, $used + 1, $data, $request), false];
            });
        } catch (QueryException $e) {
            // A parallel request won the race for this attempt number: resume what it created.
            $attempt = Attempt::where('quiz_id', $quiz->id)->where('user_id', $student->id)->where('status', 'in_progress')->first();
            if (! $attempt) {
                throw $e;
            }
            $resumed = true;
        }

        if ($resumed) {
            // Resuming on another network or device is exactly what ip_changed / device_changed flag.
            IntegrityReport::trackDevice($attempt, $request, $data['fingerprint'] ?? null);
        } else {
            if ($attempt->ends_at) {
                ForceSubmitAttempt::dispatch($attempt->id)->delay($this->finalizeAt($attempt));
            }
            $this->progress($quiz, $student->id, 'in_progress', $attempt->started_at);
        }

        return [$attempt, $resumed];
    }

    /**
     * Idempotent autosave. Each save carries the client's sequence number for that question; a
     * save with a number not higher than the stored one is a duplicate or arrived out of order,
     * and is ignored.
     */
    public function saveAnswer(Attempt $attempt, int $questionId, ?int $optionId, int $seq): array
    {
        $now = now();
        if (! $attempt->acceptsAnswersAt($now)) {
            if ($attempt->isOverdue()) {
                $this->finalize($attempt, 'auto_timeout');
            }
            abort(409, 'Time is up. This attempt has been submitted.');
        }

        $aq = AttemptQuestion::where('attempt_id', $attempt->id)->where('question_id', $questionId)->first();
        abort_unless($aq, 404, 'That question is not part of this attempt.');
        if ($optionId !== null && ! in_array($optionId, $aq->option_order, true)) {
            throw ValidationException::withMessages(['option_id' => 'That choice does not belong to this question.']);
        }

        $values = ['option_id' => $optionId, 'client_seq' => $seq, 'answered_at' => $now, 'updated_at' => $now];
        $updated = AttemptAnswer::where('attempt_id', $attempt->id)->where('question_id', $questionId)
            ->where('client_seq', '<', $seq)
            ->update([...$values, 'change_count' => DB::raw('change_count + 1')]);
        $written = $updated > 0;
        if (! $updated) {
            $written = AttemptAnswer::insertOrIgnore([...$values, 'attempt_id' => $attempt->id, 'question_id' => $questionId,
                'change_count' => 1, 'created_at' => $now]) > 0;
        }
        if ($written) {
            AttemptAnswerChange::create(['attempt_id' => $attempt->id, 'question_id' => $questionId,
                'option_id' => $optionId, 'client_seq' => $seq, 'saved_at' => $now]);
        }
        $stored = AttemptAnswer::where('attempt_id', $attempt->id)->where('question_id', $questionId)->first(['option_id', 'client_seq']);

        return [
            'question_id' => $questionId,
            'option_id' => $stored->option_id,
            'client_seq' => $stored->client_seq,
            'applied' => $stored->client_seq === $seq,
        ];
    }

    /**
     * Batched integrity events. occurred_at is the server's clock; client ids make re-sends
     * harmless. Afterwards the server recounts violations and applies the quiz's policy: the
     * browser only reports what happened, it never decides the consequence.
     */
    public function recordEvents(Attempt $attempt, array $events): array
    {
        $now = now();
        $accepting = $attempt->isInProgress() || ($attempt->submitted_at && $attempt->submitted_at->gt($now->copy()->subMinutes(2)));
        abort_unless($accepting, 409, 'This attempt is closed.');

        $rows = array_map(fn ($e) => [
            'attempt_id' => $attempt->id,
            'type' => $e['type'],
            'occurred_at' => $now,
            'client_at' => isset($e['client_at']) ? Carbon::parse($e['client_at'])->utc() : null,
            'duration_ms' => $e['duration_ms'] ?? null,
            'meta' => isset($e['meta']) ? json_encode($e['meta']) : null,
            'client_id' => $e['id'] ?? (string) Str::uuid(),
            'created_at' => $now,
        ], $events);

        $stored = AttemptEvent::insertOrIgnore($rows);

        $quiz = $attempt->quiz;
        $before = $attempt->violation_count;
        if ($attempt->isInProgress()) {
            $count = IntegrityReport::recountViolations($attempt);
            if ($quiz->violation_policy === 'auto_submit' && $quiz->violation_threshold && $count >= $quiz->violation_threshold) {
                $attempt = $this->finalize($attempt, 'auto_violation');
            }
        }

        return [
            'stored' => $stored,
            'violation_count' => $attempt->violation_count,
            'violation_policy' => $quiz->violation_policy,
            'violation_threshold' => $quiz->violation_threshold,
            // The student is warned (policy "warn") or told why the attempt ended ("auto_submit").
            'warn' => $quiz->violation_policy !== 'log_only' && $attempt->violation_count > $before,
            'status' => $attempt->status,
            'submit_type' => $attempt->submit_type,
        ];
    }

    public function submit(Attempt $attempt, array $data, Request $request): Attempt
    {
        if ($attempt->isOverdue()) {
            return $this->finalize($attempt, 'auto_timeout');
        }
        if (! $attempt->isInProgress()) {
            abort(409, 'This attempt has already been submitted.');
        }
        IntegrityReport::trackDevice($attempt, $request, $data['fingerprint'] ?? null);

        return $this->finalize($attempt, 'manual', [
            'honesty_accepted_at' => now(),
            'submit_ip' => $request->ip(),
            'submit_user_agent' => mb_substr((string) $request->userAgent(), 0, 1000),
            'submit_fingerprint' => $data['fingerprint'] ?? null,
        ]);
    }

    /**
     * Close the attempt exactly once (conditional update), then grade it. Safe to call from the
     * submit request, the delayed job and the scheduler sweep at the same time.
     */
    public function finalize(Attempt $attempt, string $type, array $extra = []): Attempt
    {
        // A time-out happened at the deadline, even if the job, the sweep or the next page load
        // that notices it runs later (for example while the queue was down).
        $at = $type === 'auto_timeout' && $attempt->ends_at && $attempt->ends_at->lt(now()) ? $attempt->ends_at : now();
        $claimed = Attempt::whereKey($attempt->id)->where('status', 'in_progress')
            ->update([...$extra, 'status' => 'submitted', 'submitted_at' => $at, 'submit_type' => $type, 'updated_at' => now()]);
        $attempt->refresh();
        if ($claimed) {
            $this->grade($attempt);
            $this->progress($attempt->quiz, $attempt->user_id, 'done', $attempt->submitted_at);
        }

        return $attempt;
    }

    /** Objective grading by option ID (never by the letter shown to the student). */
    public function grade(Attempt $attempt): void
    {
        $aqs = AttemptQuestion::where('attempt_id', $attempt->id)->get()->keyBy('question_id');
        $correct = DB::table('question_options')->whereIn('question_id', $aqs->keys())->where('is_correct', true)
            ->get(['question_id', 'id'])->groupBy('question_id')->map(fn ($g) => $g->pluck('id')->all());
        $answers = AttemptAnswer::where('attempt_id', $attempt->id)->get();

        $score = 0.0;
        foreach ($answers as $ans) {
            $aq = $aqs->get($ans->question_id);
            if (! $aq) {
                continue;
            }
            $ok = $ans->option_id !== null && in_array($ans->option_id, $correct->get($ans->question_id, []), true);
            $points = $ok ? (float) $aq->points : 0.0;
            $score += $points;
            $ans->forceFill(['is_correct' => $ok, 'points_awarded' => $points])->save();
        }

        $attempt->forceFill(['score' => round($score, 2), 'status' => 'graded'])->save();
    }

    /** Scheduler backup for the delayed job: finalize every attempt past ends_at + grace. */
    public function sweep(): int
    {
        $n = 0;
        Attempt::where('status', 'in_progress')->whereNotNull('ends_at')
            ->where('ends_at', '<', now()->subSeconds(config('lms.exam.grace_seconds')))
            ->with('quiz')->chunkById(100, function ($attempts) use (&$n) {
                foreach ($attempts as $a) {
                    $this->finalize($a, 'auto_timeout');
                    $n++;
                }
            });

        return $n;
    }

    // ----- Teacher tools (all audited with a reason) -----

    public function grantExtraTime(Attempt $attempt, int $minutes, string $reason): Attempt
    {
        if (! $attempt->isInProgress()) {
            throw ValidationException::withMessages(['minutes' => 'This attempt is already submitted. Reopen it instead.']);
        }
        if (! $attempt->ends_at) {
            throw ValidationException::withMessages(['minutes' => 'This attempt has no time limit.']);
        }
        $attempt->forceFill([
            'ends_at' => $attempt->ends_at->copy()->addMinutes($minutes),
            'extra_time_seconds' => $attempt->extra_time_seconds + $minutes * 60,
        ])->save();
        ForceSubmitAttempt::dispatch($attempt->id)->delay($this->finalizeAt($attempt));
        AuditLogger::log('attempt.extra_time', $attempt, ['minutes' => $minutes, 'reason' => $reason, 'ends_at' => $attempt->ends_at->toIso8601String()]);

        return $attempt;
    }

    public function reopen(Attempt $attempt, int $minutes, string $reason): Attempt
    {
        if ($attempt->isInProgress()) {
            throw ValidationException::withMessages(['minutes' => 'This attempt is still in progress. Give extra time instead.']);
        }
        $before = ['score' => $attempt->score, 'submitted_at' => $attempt->submitted_at?->toIso8601String(), 'submit_type' => $attempt->submit_type];
        $attempt->forceFill([
            'status' => 'in_progress', 'submitted_at' => null, 'submit_type' => null, 'score' => null,
            'honesty_accepted_at' => null, 'ends_at' => now()->addMinutes($minutes),
            // Earlier violations stay in the report but no longer count toward auto-submit.
            'violation_count' => 0, 'violations_since' => now(),
        ])->save();
        ForceSubmitAttempt::dispatch($attempt->id)->delay($this->finalizeAt($attempt));
        $this->progress($attempt->quiz, $attempt->user_id, 'in_progress', $attempt->started_at);
        AuditLogger::log('attempt.reopened', $attempt, ['minutes' => $minutes, 'reason' => $reason, 'before' => $before]);

        return $attempt;
    }

    public function forceSubmit(Attempt $attempt, string $reason): Attempt
    {
        if (! $attempt->isInProgress()) {
            throw ValidationException::withMessages(['reason' => 'This attempt is already submitted.']);
        }
        $attempt = $this->finalize($attempt, 'teacher_forced');
        AuditLogger::log('attempt.force_submitted', $attempt, ['reason' => $reason]);

        return $attempt;
    }

    public function grantExtraAttempt(Quiz $quiz, User $student, int $count, string $reason): int
    {
        $grant = QuizAttemptGrant::firstOrCreate(['quiz_id' => $quiz->id, 'user_id' => $student->id]);
        $grant->increment('extra_attempts', $count);
        AuditLogger::log('quiz.extra_attempt', $quiz, ['student_id' => $student->id, 'count' => $count, 'reason' => $reason,
            'total_extra' => $grant->extra_attempts]);

        return $quiz->attemptsAllowedFor($student);
    }

    /** Kept score across graded attempts, by the quiz's scoring method. */
    public static function keptScore(Quiz $quiz, iterable $attempts): ?float
    {
        $graded = collect($attempts)->where('status', 'graded')->sortBy('attempt_no')->values();
        if ($graded->isEmpty()) {
            return null;
        }
        $scores = $graded->map(fn ($a) => (float) $a->score);

        return round(match ($quiz->scoring_method) {
            'last' => $scores->last(),
            'average' => $scores->avg(),
            default => $scores->max(),
        }, 2);
    }

    private function create(Quiz $quiz, User $student, int $no, array $data, Request $request): Attempt
    {
        $now = now();
        $ends = $quiz->time_limit_minutes ? $now->copy()->addMinutes($quiz->time_limit_minutes) : null;
        if ($quiz->closes_at && (! $ends || $quiz->closes_at->lt($ends))) {
            $ends = $quiz->closes_at->copy();
        }

        $attempt = Attempt::create([
            'quiz_id' => $quiz->id, 'user_id' => $student->id, 'attempt_no' => $no, 'status' => 'in_progress',
            'started_at' => $now, 'ends_at' => $ends,
            'disclosure_version' => $quiz->disclosure_version, 'disclosure_accepted_at' => $now,
            'start_ip' => $request->ip(),
            'start_user_agent' => mb_substr((string) $request->userAgent(), 0, 1000),
            'start_fingerprint' => $data['fingerprint'] ?? null,
        ]);
        ConsentLog::create(['user_id' => $student->id, 'document_type' => 'exam_disclosure', 'version' => $quiz->disclosure_version,
            'accepted_at' => $now, 'ip' => $request->ip()]);

        // Draw questions from each pool, then fix the question order and every option order for good.
        $drawn = collect();
        foreach ($quiz->rules()->get() as $rule) {
            $picked = Question::where('pool_id', $rule->pool_id)->inRandomOrder()->limit($rule->pick_count)
                ->with('options')->get();
            foreach ($picked as $q) {
                $drawn->push([$q, $rule->points_override !== null ? (float) $rule->points_override : (float) $q->points]);
            }
        }
        if ($quiz->shuffle_questions) {
            $drawn = $drawn->shuffle();
        }

        $max = 0.0;
        $rows = [];
        foreach ($drawn->values() as $i => [$q, $points]) {
            $ids = $q->options->pluck('id');
            if ($quiz->shuffle_options && $q->type !== 'true_false') {
                $ids = $ids->shuffle();
            }
            $rows[] = ['attempt_id' => $attempt->id, 'question_id' => $q->id, 'position' => $i + 1,
                'option_order' => json_encode($ids->values()->all()), 'points' => $points];
            $max += $points;
        }
        AttemptQuestion::insert($rows);
        $attempt->forceFill(['max_score' => round($max, 2)])->save();

        return $attempt;
    }

    private function finalizeAt(Attempt $a): Carbon
    {
        return $a->ends_at->copy()->addSeconds(config('lms.exam.grace_seconds') + 1);
    }

    private function progress(Quiz $quiz, int $userId, string $status, ?Carbon $at): void
    {
        if (! $quiz->activity_id) {
            return;
        }
        $p = ActivityProgress::firstOrNew(['activity_id' => $quiz->activity_id, 'user_id' => $userId]);
        if ($status === 'done') {
            $p->status = 'done';
            $p->completed_at ??= $at;
        } elseif (! in_array($p->status, ActivityProgress::COMPLETED, true)) {
            $p->status = 'in_progress';
        }
        $p->started_at ??= $at;
        $p->save();
    }
}
