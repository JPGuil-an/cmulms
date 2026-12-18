<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class QuestionPool extends Model
{
    use SoftDeletes;

    protected $fillable = ['course_id', 'created_by', 'name', 'description', 'tags'];

    protected function casts(): array
    {
        return ['tags' => 'array'];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function questions(): HasMany
    {
        return $this->hasMany(Question::class, 'pool_id');
    }
}
