<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

class Assignment extends Model
{
    use SoftDeletes, StoresUtc;

    public const LATE_DEFAULTS = ['accept_late' => true, 'penalty_per_day' => 0, 'max_late_days' => null];

    protected $fillable = ['course_id', 'created_by', 'grade_category_id', 'title', 'instructions', 'due_at', 'late_policy',
        'max_points', 'allow_resubmit', 'max_files', 'is_published', 'published_at', 'activity_id'];

    protected function casts(): array
    {
        return [
            'due_at' => 'datetime', 'published_at' => 'datetime', 'late_policy' => 'array',
            'max_points' => 'decimal:2', 'allow_resubmit' => 'boolean', 'is_published' => 'boolean', 'max_files' => 'integer',
        ];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function activity(): BelongsTo
    {
        return $this->belongsTo(Activity::class);
    }

    public function submissions(): HasMany
    {
        return $this->hasMany(Submission::class);
    }

    /** Constrain to the viewer when eager loading. */
    public function mySubmission(): HasOne
    {
        return $this->hasOne(Submission::class);
    }

    public function latePolicy(): array
    {
        return [...self::LATE_DEFAULTS, ...($this->late_policy ?? [])];
    }

    /** The last moment a submission is accepted (null = always open). */
    public function closesAt(): ?Carbon
    {
        if (! $this->due_at) {
            return null;
        }
        $p = $this->latePolicy();
        if (! $p['accept_late']) {
            return $this->due_at;
        }

        return $p['max_late_days'] ? $this->due_at->copy()->addDays((int) $p['max_late_days']) : null;
    }

    public function acceptsSubmissionsAt(Carbon $t): bool
    {
        $close = $this->closesAt();

        return $close === null || $t->lte($close);
    }

    /** Whole days late, counted per started 24 hours after the due time. */
    public function lateDays(Carbon $t): int
    {
        if (! $this->due_at || $t->lte($this->due_at)) {
            return 0;
        }

        return (int) ceil($this->due_at->diffInSeconds($t) / 86400);
    }

    public function penaltyFor(int $lateDays): float
    {
        return min(100.0, $lateDays * (float) $this->latePolicy()['penalty_per_day']);
    }
}
