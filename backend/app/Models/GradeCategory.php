<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GradeCategory extends Model
{
    protected $fillable = ['course_id', 'name', 'weight', 'includes_attendance', 'position'];

    protected function casts(): array
    {
        return ['weight' => 'decimal:2', 'includes_attendance' => 'boolean', 'position' => 'integer'];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }
}
