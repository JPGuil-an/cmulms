<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Question extends Model
{
    use SoftDeletes;

    public const TYPES = ['single', 'true_false'];

    protected $fillable = ['pool_id', 'type', 'body', 'points', 'difficulty', 'explanation'];

    protected function casts(): array
    {
        return ['points' => 'decimal:2'];
    }

    public function pool(): BelongsTo
    {
        return $this->belongsTo(QuestionPool::class, 'pool_id');
    }

    public function options(): HasMany
    {
        return $this->hasMany(QuestionOption::class)->orderBy('position');
    }

    public function attemptQuestions(): HasMany
    {
        return $this->hasMany(AttemptQuestion::class);
    }

    /** A question that has appeared in any attempt is frozen, so past grades cannot change. */
    public function isUsed(): bool
    {
        return AttemptQuestion::where('question_id', $this->id)->exists();
    }
}
