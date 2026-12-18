<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class QuizPoolRule extends Model
{
    protected $fillable = ['quiz_id', 'pool_id', 'pick_count', 'points_override', 'position'];

    protected function casts(): array
    {
        return ['pick_count' => 'integer', 'points_override' => 'decimal:2', 'position' => 'integer'];
    }

    public function quiz(): BelongsTo
    {
        return $this->belongsTo(Quiz::class);
    }

    public function pool(): BelongsTo
    {
        return $this->belongsTo(QuestionPool::class, 'pool_id')->withTrashed();
    }
}
