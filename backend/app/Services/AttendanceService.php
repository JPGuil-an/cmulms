<?php

namespace App\Services;

use App\Jobs\NotifyCourseStudents;
use App\Models\Activity;
use App\Models\ActivityProgress;
use App\Models\AttendanceCaptureToken;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\Course;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Attendance rules. Every time used here is the server clock; the client never sends one.
 */
class AttendanceService
{
    private const FIELDS = ['title', 'opens_at', 'closes_at', 'late_after', 'requires_code', 'code_rotates_minutes'];

    public function __construct(private AttendanceCode $codes) {}

    public function create(Course $course, User $teacher, array $data): AttendanceSession
    {
        $session = DB::transaction(function () use ($course, $teacher, $data) {
            $session = $course->attendanceSessions()->create([
                ...Arr::only($data, self::FIELDS),
                'created_by' => $teacher->id,
                'code_secret' => ! empty($data['requires_code']) ? AttendanceCode::newSecret() : null,
            ]);
            $this->syncActivity($session);

            return $session;
        });

        AuditLogger::log('attendance.session_created', $session, ['course_id' => $course->id]);

        NotifyCourseStudents::dispatch($course->id, [
            'kind' => 'attendance',
            'title' => "Attendance: {$session->title}",
            'excerpt' => 'Check-in opens '.$session->opens_at->timezone(config('lms.timezone'))->format('M j, g:i A').'.',
            'course_id' => $course->id,
            'course_code' => $course->code,
            'activity_id' => $session->activity_id,
            'due_at' => $session->closes_at->toIso8601String(),
            'url' => $this->url($session),
        ]);

        return $session;
    }

    public function update(AttendanceSession $session, array $data): AttendanceSession
    {
        $changed = [];
        DB::transaction(function () use ($session, $data, &$changed) {
            $session->fill(Arr::only($data, self::FIELDS));
            if (! $session->requires_code) {
                $session->code_rotates_minutes = null;
            } elseif (! $session->code_secret) {
                $session->code_secret = AttendanceCode::newSecret();
            }
            $lateChanged = $session->isDirty('late_after');
            $changed = array_values(array_diff(array_keys($session->getDirty()), ['code_secret']));
            $session->save();

            // Re-opened (closing time moved into the future): undo automatic absences.
            if ($session->finalized_at && $session->closes_at->isFuture()) {
                $auto = $session->records()->where('status', 'absent')->whereNull('submitted_at')->whereNull('override_by');
                $userIds = $auto->pluck('user_id');
                $auto->delete();
                if ($session->activity_id) {
                    ActivityProgress::where('activity_id', $session->activity_id)->whereIn('user_id', $userIds)->delete();
                }
                $session->update(['finalized_at' => null]);
            }

            // A moved late threshold re-grades self check-ins the teacher has not overridden.
            if ($lateChanged) {
                $session->records()->whereNotNull('submitted_at')->whereNull('override_by')->get()
                    ->each(function (AttendanceRecord $r) use ($session) {
                        $status = $session->statusAt($r->submitted_at);
                        if ($status !== $r->status) {
                            $r->update(['status' => $status]);
                            $this->syncProgress($session, $r);
                        }
                    });
            }

            $this->syncActivity($session);
        });

        if ($changed) {
            AuditLogger::log('attendance.session_updated', $session, ['changes' => $changed]);
        }

        return $session->refresh();
    }

    public function delete(AttendanceSession $session): void
    {
        if ($session->records()->exists()) {
            throw ValidationException::withMessages(['session' => 'Attendance has already been recorded for this session, so it cannot be deleted.']);
        }
        DB::transaction(function () use ($session) {
            $session->activity?->delete();
            $session->delete();
        });
        AuditLogger::log('attendance.session_deleted', $session);
    }

    public function regenerateCode(AttendanceSession $session): void
    {
        if (! $session->requires_code) {
            throw ValidationException::withMessages(['requires_code' => 'This session does not use an access code.']);
        }
        $session->update(['code_secret' => AttendanceCode::newSecret()]);
        AuditLogger::log('attendance.code_regenerated', $session);
    }

    /**
     * Check the access code (server side only) and issue a single-use capture token.
     * Without a valid token the photo submission is refused, so the capture step is unreachable
     * without the code.
     *
     * @return array{token: string, expires_at: string}
     */
    public function issueToken(AttendanceSession $session, User $student, ?string $code): array
    {
        $this->assertCanCheckIn($session, $student);
        if (! $this->codes->matches($session, (string) $code)) {
            throw ValidationException::withMessages(['code' => 'That code is not correct. Check the code your teacher is showing.']);
        }

        $token = Str::random(48);
        $expires = now()->addMinutes(config('lms.attendance.token_ttl_minutes'));
        AttendanceCaptureToken::create([
            'attendance_session_id' => $session->id,
            'user_id' => $student->id,
            'token_hash' => hash('sha256', $token),
            'expires_at' => $expires,
        ]);

        return ['token' => $token, 'expires_at' => $expires->toIso8601String()];
    }

    public function submit(AttendanceSession $session, User $student, string $token, UploadedFile $photo, Request $request): AttendanceRecord
    {
        $now = now();
        if ($session->records()->where('user_id', $student->id)->exists()) {
            abort(409, 'Your attendance for this session is already recorded.');
        }

        // Claim the token atomically: right session, right student, unexpired, unused.
        $claimed = AttendanceCaptureToken::where('token_hash', hash('sha256', $token))
            ->where('attendance_session_id', $session->id)->where('user_id', $student->id)
            ->whereNull('used_at')->where('expires_at', '>', $now)
            ->update(['used_at' => $now]);
        if (! $claimed) {
            throw ValidationException::withMessages(['token' => 'Your check-in has expired. Enter the code again to retake the photo.']);
        }

        [$bytes, $ext] = $this->normalisePhoto($photo);
        $disk = config('lms.attendance.disk');
        $path = "attendance/{$session->id}/".Str::uuid().".{$ext}";
        Storage::disk($disk)->put($path, $bytes);

        try {
            $record = $session->records()->create([
                'user_id' => $student->id,
                'status' => $session->statusAt($now),
                'submitted_at' => $now,
                'photo_disk' => $disk,
                'photo_path' => $path,
                'ip' => $request->ip(),
                'user_agent' => mb_substr((string) $request->userAgent(), 0, 1000),
            ]);
        } catch (QueryException $e) {
            Storage::disk($disk)->delete($path);
            abort(409, 'Your attendance for this session is already recorded.');
        }

        $this->syncProgress($session, $record);

        return $record;
    }

    /** Teacher sets a student's status (override of an existing record, or a manual mark). Always audited. */
    public function setStatus(AttendanceSession $session, User $student, string $status, string $reason, User $actor): AttendanceRecord
    {
        $record = $session->records()->firstOrNew(['user_id' => $student->id]);
        $before = $record->exists ? $record->status : null;
        $record->fill([
            'status' => $status,
            'override_by' => $actor->id,
            'override_reason' => $reason,
            'overridden_at' => now(),
        ])->save();

        $this->syncProgress($session, $record);
        AuditLogger::log('attendance.status_overridden', $record, [
            'session_id' => $session->id, 'student_id' => $student->id,
            'from' => $before, 'to' => $status, 'reason' => $reason,
        ], $actor);

        return $record;
    }

    /**
     * Scheduler sweep: after a session closes (plus the capture-token lifetime, so an in-flight
     * check-in can still land), record every active student without a record as absent.
     */
    public function finalizeDue(): int
    {
        $cutoff = now()->subMinutes(config('lms.attendance.token_ttl_minutes'));
        $n = 0;
        AttendanceSession::whereNull('finalized_at')->where('closes_at', '<=', $cutoff)
            ->chunkById(50, function ($sessions) use (&$n) {
                foreach ($sessions as $s) {
                    if (AttendanceSession::whereKey($s->id)->whereNull('finalized_at')->update(['finalized_at' => now()])) {
                        $this->recordAbsentees($s);
                        $n++;
                    }
                }
            });

        return $n;
    }

    /** Retention: delete photos of sessions that closed more than the retention period ago. Records stay. */
    public function purgePhotos(): int
    {
        $cutoff = now()->subDays(config('lms.attendance.photo_retention_days'));
        $n = 0;
        AttendanceRecord::whereNotNull('photo_path')
            ->whereHas('session', fn ($q) => $q->withTrashed()->where('closes_at', '<', $cutoff))
            ->chunkById(200, function ($records) use (&$n) {
                foreach ($records as $r) {
                    $r->deletePhoto();
                    $n++;
                }
            });
        AttendanceCaptureToken::where('expires_at', '<', now()->subDay())->delete();

        return $n;
    }

    public function url(AttendanceSession $s): string
    {
        return "/courses/{$s->course_id}/attendance/{$s->id}";
    }

    private function assertCanCheckIn(AttendanceSession $session, User $student): void
    {
        $state = $session->state();
        if ($state === 'upcoming') {
            abort(422, 'Check-in has not opened yet.');
        }
        if ($state === 'closed') {
            abort(422, 'Check-in for this session is closed.');
        }
        if ($session->records()->where('user_id', $student->id)->exists()) {
            abort(409, 'Your attendance for this session is already recorded.');
        }
    }

    private function recordAbsentees(AttendanceSession $s): void
    {
        $s->course->activeStudents()
            ->whereNotIn('id', AttendanceRecord::where('attendance_session_id', $s->id)->select('user_id'))
            ->chunkById(200, function ($students) use ($s) {
                foreach ($students as $u) {
                    $record = $s->records()->firstOrCreate(['user_id' => $u->id], ['status' => 'absent']);
                    $this->syncProgress($s, $record);
                }
            });
    }

    private function syncProgress(AttendanceSession $s, AttendanceRecord $r): void
    {
        if (! $s->activity_id) {
            return;
        }
        $status = AttendanceRecord::PROGRESS[$r->status];
        $at = $r->submitted_at ?? $r->overridden_at ?? now();
        ActivityProgress::updateOrCreate(
            ['activity_id' => $s->activity_id, 'user_id' => $r->user_id],
            [
                'status' => $status,
                'started_at' => $at,
                'completed_at' => in_array($status, ActivityProgress::COMPLETED, true) ? $at : null,
            ],
        );
    }

    private function syncActivity(AttendanceSession $s): void
    {
        $activity = $s->activity ?? new Activity(['course_id' => $s->course_id, 'type' => 'attendance']);
        if ($activity->exists && $activity->due_at && ! $activity->due_at->eq($s->closes_at)) {
            $activity->reminded_at = null;
        }
        $activity->fill([
            'title' => $s->title,
            'visible_at' => null, // students see upcoming sessions on their dashboard
            'opens_at' => $s->opens_at,
            'due_at' => $s->closes_at,
            'ref_type' => AttendanceSession::class,
            'ref_id' => $s->id,
        ])->save();

        if ($s->activity_id !== $activity->id) {
            $s->forceFill(['activity_id' => $activity->id])->save();
        }
        $s->setRelation('activity', $activity);
    }

    /**
     * Decode and re-encode the photo as JPEG: rejects anything that is not a real image,
     * caps the size, and drops EXIF metadata (including GPS) the browser might have added.
     *
     * @return array{0: string, 1: string}
     */
    private function normalisePhoto(UploadedFile $photo): array
    {
        $raw = (string) file_get_contents($photo->getRealPath());
        if (! function_exists('imagecreatefromstring')) {
            return [$raw, $photo->guessExtension() ?: 'jpg'];
        }
        $img = @imagecreatefromstring($raw);
        if (! $img) {
            throw ValidationException::withMessages(['photo' => 'The photo could not be read. Please retake it.']);
        }
        $w = imagesx($img);
        $h = imagesy($img);
        $max = config('lms.attendance.photo_max_side');
        if (max($w, $h) > $max) {
            $scale = $max / max($w, $h);
            $resized = imagescale($img, (int) round($w * $scale), (int) round($h * $scale));
            imagedestroy($img);
            $img = $resized;
        }
        ob_start();
        imagejpeg($img, null, 82);
        $bytes = (string) ob_get_clean();
        imagedestroy($img);

        return [$bytes, 'jpg'];
    }
}
