<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\Attempt;
use App\Models\AuditLog;
use App\Models\Course;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Read-only view of the effective settings. Settings are changed in the server's .env, not here. */
class SystemController extends Controller
{
    public function show()
    {
        $lastRun = fn (string $action) => AuditLog::where('action', $action)->latest('id')->value('created_at')?->toIso8601String();

        return response()->json([
            'app' => ['env' => app()->environment(), 'debug' => (bool) config('app.debug'), 'timezone' => config('lms.timezone'),
                'queue' => config('queue.default'), 'cache' => config('cache.default'), 'session_secure_cookie' => (bool) config('session.secure')],
            'versions' => ['privacy_notice' => config('privacy.version'), 'exam_disclosure' => config('disclosure.version'),
                'laravel' => app()->version(), 'php' => PHP_VERSION],
            'security' => ['login_max_attempts' => config('lms.login.max_attempts'), 'lockout_minutes' => config('lms.login.lockout_minutes'),
                'api_rate_per_minute' => config('lms.api_rate_per_minute')],
            'retention' => [
                'attendance_photo_days' => config('lms.attendance.photo_retention_days'),
                'exam_integrity_days' => config('lms.retention.exam_integrity_days'),
                'notification_days' => config('lms.retention.notification_days'),
                'last_exam_integrity_purge' => $lastRun('retention.exam_integrity_purged'),
            ],
            'uploads' => ['attachment_max_mb' => round(config('lms.attachments.max_kb') / 1024), 'submission_max_mb' => round(config('lms.assignments.max_kb') / 1024)],
            'dpo_contact' => config('privacy.dpo_contact'),
            'counts' => [
                'users' => User::query()->select('role', DB::raw('count(*) as n'))->groupBy('role')->pluck('n', 'role'),
                'courses' => Course::count(),
                'attempts_in_progress' => Attempt::where('status', 'in_progress')->count(),
                'failed_jobs' => DB::table('failed_jobs')->count(),
            ],
            'server_now' => now()->toIso8601String(),
        ]);
    }
}
