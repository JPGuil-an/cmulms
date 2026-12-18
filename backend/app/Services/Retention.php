<?php

namespace App\Services;

use App\Models\Attempt;
use App\Models\AttemptAnswerChange;
use App\Models\AttemptEvent;
use Illuminate\Support\Facades\DB;

/**
 * Data retention (RA 10173: keep personal data no longer than needed).
 * Attendance photos are handled by AttendanceService::purgePhotos.
 */
class Retention
{
    /**
     * Delete exam integrity data a set time after the course's term ends (or, without a term end date,
     * after the quiz closed / the attempt was submitted). Scores, answers and the submit type stay:
     * they are the academic record.
     */
    public function purgeExamIntegrity(): int
    {
        $cutoff = now()->subDays(config('lms.retention.exam_integrity_days'));
        $n = 0;

        Attempt::query()->select('attempts.id')
            ->join('quizzes', 'quizzes.id', '=', 'attempts.quiz_id')
            ->join('courses', 'courses.id', '=', 'quizzes.course_id')
            ->leftJoin('terms', 'terms.id', '=', 'courses.term_id')
            ->whereNull('attempts.integrity_purged_at')
            ->where('attempts.status', '!=', 'in_progress')
            ->where(function ($q) use ($cutoff) {
                $q->where(fn ($q) => $q->whereNotNull('terms.ends_on')->where('terms.ends_on', '<', $cutoff->toDateString()))
                    ->orWhere(fn ($q) => $q->whereNull('terms.ends_on')
                        ->whereRaw('coalesce(quizzes.closes_at, attempts.submitted_at) < ?', [$cutoff->format('Y-m-d H:i:s')]));
            })
            ->chunkById(200, function ($attempts) use (&$n) {
                $ids = $attempts->pluck('id');
                DB::transaction(function () use ($ids) {
                    AttemptEvent::whereIn('attempt_id', $ids)->delete();
                    AttemptAnswerChange::whereIn('attempt_id', $ids)->delete();
                    Attempt::whereIn('id', $ids)->update([
                        'start_ip' => null, 'submit_ip' => null, 'last_ip' => null,
                        'start_user_agent' => null, 'submit_user_agent' => null,
                        'start_fingerprint' => null, 'submit_fingerprint' => null, 'last_fingerprint' => null,
                        'integrity_purged_at' => now(),
                    ]);
                });
                $n += $ids->count();
            }, 'attempts.id', 'id');

        if ($n) {
            AuditLogger::log('retention.exam_integrity_purged', null, ['attempts' => $n, 'cutoff' => $cutoff->toIso8601String()]);
        }

        return $n;
    }

    /** Read notifications past the retention period. */
    public function purgeNotifications(): int
    {
        return DB::table('notifications')->whereNotNull('read_at')
            ->where('read_at', '<', now()->subDays(config('lms.retention.notification_days')))->delete();
    }
}
