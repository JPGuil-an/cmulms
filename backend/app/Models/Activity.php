<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A to-do item on a student's dashboard. Quizzes, assignments and attendance sessions
 * create one in later phases; Phase 2 creates "reading" activities from material posts.
 */
class Activity extends Model
{
    use HasFactory, SoftDeletes, StoresUtc;

    public const TYPES = ['quiz', 'assignment', 'reading', 'attendance'];

    /** Only these types may be completed by the student themselves. The rest are set by the server. */
    public const SELF_REPORTED = ['reading'];

    protected $fillable = ['course_id', 'type', 'title', 'visible_at', 'opens_at', 'due_at',
        'time_limit_minutes', 'ref_type', 'ref_id', 'points', 'reminded_at'];

    protected function casts(): array
    {
        return [
            'visible_at' => 'datetime', 'opens_at' => 'datetime', 'due_at' => 'datetime',
            'reminded_at' => 'datetime', 'points' => 'decimal:2', 'time_limit_minutes' => 'integer',
        ];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function ref(): MorphTo
    {
        return $this->morphTo();
    }

    public function progress(): HasMany
    {
        return $this->hasMany(ActivityProgress::class);
    }

    public function myProgress(): HasOne
    {
        return $this->hasOne(ActivityProgress::class)->where('user_id', auth()->id() ?? 0);
    }

    public function isVisible(): bool
    {
        return $this->visible_at === null || $this->visible_at->lte(now());
    }

    public function scopeVisible(Builder $q): Builder
    {
        return $q->where(fn ($w) => $w->whereNull('visible_at')->orWhere('visible_at', '<=', now()));
    }
}
