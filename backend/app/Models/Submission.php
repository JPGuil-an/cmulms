<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Submission extends Model
{
    use StoresUtc;

    protected $fillable = ['assignment_id', 'user_id', 'submitted_at', 'is_late', 'late_days', 'penalty_percent', 'text',
        'version', 'score', 'final_score', 'feedback', 'graded_at', 'graded_by'];

    protected function casts(): array
    {
        return [
            'submitted_at' => 'datetime', 'graded_at' => 'datetime', 'is_late' => 'boolean', 'late_days' => 'integer',
            'penalty_percent' => 'decimal:2', 'score' => 'decimal:2', 'final_score' => 'decimal:2', 'version' => 'integer',
        ];
    }

    public function assignment(): BelongsTo
    {
        return $this->belongsTo(Assignment::class)->withTrashed();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function files(): HasMany
    {
        return $this->hasMany(SubmissionFile::class);
    }

    public function isGraded(): bool
    {
        return $this->graded_at !== null;
    }
}
