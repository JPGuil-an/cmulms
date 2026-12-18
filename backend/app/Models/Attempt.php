<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Attempt extends Model
{
    use StoresUtc;

    public const EVENT_TYPES = ['tab_hidden', 'tab_visible', 'blur', 'focus', 'mouse_leave', 'fullscreen_exit',
        'copy', 'paste', 'cut', 'contextmenu', 'printscreen', 'shortcut', 'face_missing', 'multiple_faces',
        'camera_off', 'camera_restored', 'ip_changed', 'device_changed', 'offline', 'online'];

    /** Recorded by the server only; a browser cannot report these. */
    public const SERVER_EVENT_TYPES = ['ip_changed', 'device_changed'];

    /** Leaving the exam. Events close together count as one episode (see IntegrityReport::episodes). */
    public const VIOLATION_TYPES = ['tab_hidden', 'blur', 'fullscreen_exit'];

    protected $fillable = ['quiz_id', 'user_id', 'attempt_no', 'status', 'started_at', 'ends_at', 'submitted_at',
        'submit_type', 'score', 'max_score', 'disclosure_version', 'disclosure_accepted_at', 'honesty_accepted_at',
        'start_ip', 'submit_ip', 'start_user_agent', 'submit_user_agent', 'start_fingerprint', 'submit_fingerprint',
        'extra_time_seconds', 'violation_count', 'violations_since', 'last_ip', 'last_fingerprint'];

    protected function casts(): array
    {
        return [
            'started_at' => 'datetime', 'ends_at' => 'datetime', 'submitted_at' => 'datetime', 'integrity_purged_at' => 'datetime',
            'disclosure_accepted_at' => 'datetime', 'honesty_accepted_at' => 'datetime', 'violations_since' => 'datetime',
            'violation_count' => 'integer',
            'score' => 'decimal:2', 'max_score' => 'decimal:2', 'attempt_no' => 'integer', 'extra_time_seconds' => 'integer',
        ];
    }

    public function quiz(): BelongsTo
    {
        return $this->belongsTo(Quiz::class)->withTrashed();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function questions(): HasMany
    {
        return $this->hasMany(AttemptQuestion::class)->orderBy('position');
    }

    public function answers(): HasMany
    {
        return $this->hasMany(AttemptAnswer::class);
    }

    public function answerChanges(): HasMany
    {
        return $this->hasMany(AttemptAnswerChange::class)->orderBy('saved_at')->orderBy('id');
    }

    public function events(): HasMany
    {
        return $this->hasMany(AttemptEvent::class)->orderBy('occurred_at')->orderBy('id');
    }

    public function isInProgress(): bool
    {
        return $this->status === 'in_progress';
    }

    /** Answers are accepted until ends_at plus a short grace for network latency. */
    public function acceptsAnswersAt(\DateTimeInterface $at): bool
    {
        return $this->isInProgress()
            && ($this->ends_at === null || $at <= $this->ends_at->copy()->addSeconds(config('lms.exam.grace_seconds')));
    }

    public function isOverdue(): bool
    {
        return $this->isInProgress() && ! $this->acceptsAnswersAt(now());
    }

    public function remainingSeconds(): ?int
    {
        return $this->ends_at ? max(0, (int) now()->diffInSeconds($this->ends_at, false)) : null;
    }
}
