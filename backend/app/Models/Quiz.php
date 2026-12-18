<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

class Quiz extends Model
{
    use SoftDeletes, StoresUtc;

    public const REVIEW_DEFAULTS = ['show_score' => 'immediately', 'show_answers' => 'after_close'];

    protected $fillable = ['course_id', 'created_by', 'activity_id', 'title', 'instructions', 'opens_at', 'closes_at',
        'time_limit_minutes', 'max_attempts', 'scoring_method', 'shuffle_questions', 'shuffle_options',
        'camera_required', 'fullscreen_required', 'desktop_only', 'violation_policy', 'violation_threshold',
        'review_settings', 'disclosure_version', 'is_published', 'published_at', 'grade_category_id'];

    protected function casts(): array
    {
        return [
            'opens_at' => 'datetime', 'closes_at' => 'datetime', 'published_at' => 'datetime',
            'time_limit_minutes' => 'integer', 'max_attempts' => 'integer', 'violation_threshold' => 'integer',
            'shuffle_questions' => 'boolean', 'shuffle_options' => 'boolean', 'camera_required' => 'boolean',
            'fullscreen_required' => 'boolean', 'desktop_only' => 'boolean', 'is_published' => 'boolean',
            'review_settings' => 'array',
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

    public function rules(): HasMany
    {
        return $this->hasMany(QuizPoolRule::class)->orderBy('position')->orderBy('id');
    }

    public function attempts(): HasMany
    {
        return $this->hasMany(Attempt::class);
    }

    public function review(): array
    {
        return [...self::REVIEW_DEFAULTS, ...($this->review_settings ?? [])];
    }

    /** Whether students may see their score now (review setting plus the close time). */
    public function scoreReleased(): bool
    {
        $when = $this->review()['show_score'];

        return $when === 'immediately' || ($when === 'after_close' && $this->state() === 'closed');
    }

    /** upcoming | open | closed, by the server clock. */
    public function state(?Carbon $at = null): string
    {
        $at ??= now();

        return match (true) {
            $this->opens_at && $at->lt($this->opens_at) => 'upcoming',
            $this->closes_at && $at->gte($this->closes_at) => 'closed',
            default => 'open',
        };
    }

    public function attemptsAllowedFor(User $user): int
    {
        $extra = (int) QuizAttemptGrant::where('quiz_id', $this->id)->where('user_id', $user->id)->value('extra_attempts');

        return $this->max_attempts + $extra;
    }

    /** Sum of the points a full attempt is worth, from the pool rules. */
    public function totalPoints(): float
    {
        $total = 0.0;
        foreach ($this->rules()->with('pool')->get() as $rule) {
            if ($rule->points_override !== null) {
                $total += $rule->pick_count * (float) $rule->points_override;
            } else {
                $avg = (float) Question::where('pool_id', $rule->pool_id)->avg('points');
                $total += $rule->pick_count * $avg;
            }
        }

        return round($total, 2);
    }
}
