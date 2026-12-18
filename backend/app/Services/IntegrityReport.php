<?php

namespace App\Services;

use App\Models\Attempt;
use App\Models\AttemptEvent;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * Integrity signals for an attempt. Everything here is a flag for a teacher to review, never an
 * automatic finding of cheating: notifications, OS pop-ups and a weak connection cause the same
 * events as a student leaving on purpose.
 */
class IntegrityReport
{
    /**
     * Count episodes: events of the given types, ordered by the browser's time, where an event
     * within `violation_merge_seconds` of the previous one belongs to the same episode. A tab
     * switch fires both "blur" and "tab_hidden"; that is one departure, not two.
     */
    public static function episodes(Collection $events, array $types): int
    {
        $gap = config('lms.exam.violation_merge_seconds') * 1000;
        $times = $events->filter(fn ($e) => in_array($e->type, $types, true))
            ->map(fn ($e) => self::eventTime($e)->getTimestampMs())->sort()->values();

        $count = 0;
        $prev = null;
        foreach ($times as $t) {
            if ($prev === null || $t - $prev > $gap) {
                $count++;
            }
            $prev = $t;
        }

        return $count;
    }

    /**
     * The browser's clock is used only for the gaps between its own events, which a wrong clock
     * setting does not change. Batched events all share the server's receipt time, so that cannot
     * be used for grouping. Everything shown to teachers uses the server time.
     */
    public static function eventTime(AttemptEvent $e): Carbon
    {
        return $e->client_at ?? $e->occurred_at;
    }

    /** Recount the violation episodes that count toward the quiz policy and store the result. */
    public static function recountViolations(Attempt $attempt): int
    {
        $events = $attempt->events()->whereIn('type', Attempt::VIOLATION_TYPES)
            ->when($attempt->violations_since, fn ($q) => $q->where('occurred_at', '>=', $attempt->violations_since))
            ->get();
        $count = self::episodes($events, Attempt::VIOLATION_TYPES);
        if ($count !== $attempt->violation_count) {
            Attempt::whereKey($attempt->id)->update(['violation_count' => $count]);
            $attempt->violation_count = $count;
        }

        return $count;
    }

    /**
     * Compare this request's IP and device fingerprint with the last ones seen for the attempt and
     * record ip_changed / device_changed. A conditional update makes each change recorded once,
     * even when several requests arrive together.
     */
    public static function trackDevice(Attempt $attempt, Request $request, ?string $fingerprint = null): void
    {
        $fingerprint ??= $request->header('X-Device-Fingerprint');
        $fingerprint = $fingerprint ? mb_substr($fingerprint, 0, 128) : null;

        foreach ([['ip_changed', 'last_ip', 'start_ip', $request->ip()], ['device_changed', 'last_fingerprint', 'start_fingerprint', $fingerprint]] as [$type, $col, $startCol, $now]) {
            $last = $attempt->{$col} ?? $attempt->{$startCol};
            if (! $now || ! $last || $now === $last) {
                continue;
            }
            $claimed = Attempt::whereKey($attempt->id)
                ->where(fn ($q) => $attempt->{$col} === null ? $q->whereNull($col) : $q->where($col, $attempt->{$col}))
                ->update([$col => $now]);
            $attempt->{$col} = $now;
            if ($claimed) {
                $meta = $type === 'ip_changed' ? ['from' => $last, 'to' => $now]
                    : ['user_agent' => mb_substr((string) $request->userAgent(), 0, 300)];
                AttemptEvent::insert([
                    'attempt_id' => $attempt->id, 'type' => $type, 'occurred_at' => now(), 'client_at' => null,
                    'duration_ms' => null, 'meta' => json_encode($meta), 'client_id' => 'srv-'.Str::uuid(), 'created_at' => now(),
                ]);
            }
        }
    }

    /** Counts per attempt, for the report, the attempts table and the CSV export. */
    public static function summary(Attempt $attempt, Collection $events): array
    {
        $count = fn (string $type) => $events->where('type', $type)->count();
        $seconds = fn (array $types) => (int) round($events->whereIn('type', $types)->sum('duration_ms') / 1000);
        $end = $attempt->submitted_at ?? ($attempt->isInProgress() ? null : $attempt->ends_at);

        return [
            'time_taken_seconds' => $end ? (int) $attempt->started_at->diffInSeconds($end) : null,
            'tab_leaves' => self::episodes($events, ['tab_hidden', 'blur']),
            'away_seconds' => $seconds(['tab_visible', 'focus']),
            'fullscreen_exits' => $count('fullscreen_exit'),
            'mouse_leaves' => $count('mouse_leave'),
            'copy' => $count('copy'),
            'cut' => $count('cut'),
            'paste' => $count('paste'),
            'contextmenu' => $count('contextmenu'),
            'printscreen' => $count('printscreen'),
            'shortcuts' => $count('shortcut'),
            'face_missing' => $count('face_missing'),
            'face_missing_seconds' => $seconds(['face_missing']),
            'multiple_faces' => $count('multiple_faces'),
            'multiple_faces_seconds' => $seconds(['multiple_faces']),
            'camera_off' => $count('camera_off'),
            'camera_off_seconds' => $seconds(['camera_restored']),
            'offline' => $count('offline'),
            'offline_seconds' => $seconds(['online']),
            'ip_changes' => $count('ip_changed'),
            'device_changes' => $count('device_changed'),
            'violation_count' => $attempt->violation_count,
        ];
    }

    public static function build(Attempt $attempt): array
    {
        $attempt->loadMissing('quiz', 'user');
        $events = $attempt->events()->get();
        $summary = self::summary($attempt, $events);

        // Answer timeline, with options named by the letter the student saw.
        $questions = $attempt->questions()->get()->keyBy('question_id');
        $changes = $attempt->answerChanges()->get()->map(function ($c) use ($questions) {
            $aq = $questions->get($c->question_id);
            $pos = $c->option_id !== null && $aq ? array_search($c->option_id, $aq->option_order, true) : false;

            return [
                'question_position' => $aq?->position, 'question_id' => $c->question_id,
                'choice' => $c->option_id === null ? null : ($pos === false ? '?' : chr(65 + $pos)),
                'saved_at' => $c->saved_at->toIso8601String(),
            ];
        });

        $quiz = $attempt->quiz;

        return [
            'attempt' => ['id' => $attempt->id, 'attempt_no' => $attempt->attempt_no, 'status' => $attempt->status,
                'started_at' => $attempt->started_at->toIso8601String(), 'ends_at' => $attempt->ends_at?->toIso8601String(),
                'submitted_at' => $attempt->submitted_at?->toIso8601String(), 'submit_type' => $attempt->submit_type,
                'score' => $attempt->score, 'max_score' => $attempt->max_score,
                'integrity_purged_at' => $attempt->integrity_purged_at?->toIso8601String()],
            'student' => ['id' => $attempt->user->id, 'id_number' => $attempt->user->id_number, 'full_name' => $attempt->user->full_name],
            'quiz' => ['id' => $quiz->id, 'title' => $quiz->title, 'violation_policy' => $quiz->violation_policy,
                'violation_threshold' => $quiz->violation_threshold, 'camera_required' => $quiz->camera_required,
                'fullscreen_required' => $quiz->fullscreen_required],
            'summary' => $summary,
            'device' => [
                'start_ip' => $attempt->start_ip, 'submit_ip' => $attempt->submit_ip,
                'start_user_agent' => $attempt->start_user_agent, 'submit_user_agent' => $attempt->submit_user_agent,
                'start_fingerprint' => $attempt->start_fingerprint, 'submit_fingerprint' => $attempt->submit_fingerprint,
            ],
            'timeline' => $events->sortBy(fn ($e) => [$e->occurred_at->getTimestamp(), $e->id])->values()->map(fn ($e) => [
                'type' => $e->type, 'occurred_at' => $e->occurred_at->toIso8601String(),
                'client_at' => $e->client_at?->toIso8601String(), 'duration_ms' => $e->duration_ms, 'meta' => $e->meta,
            ]),
            'answer_changes' => $changes,
        ];
    }
}
