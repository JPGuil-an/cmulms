<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AttemptQuestion extends Model
{
    public $timestamps = false;

    protected $fillable = ['attempt_id', 'question_id', 'position', 'option_order', 'points'];

    protected function casts(): array
    {
        return ['option_order' => 'array', 'points' => 'decimal:2', 'position' => 'integer'];
    }

    public function question(): BelongsTo
    {
        return $this->belongsTo(Question::class)->withTrashed();
    }
}
