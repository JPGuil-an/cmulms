<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;

class AttemptAnswer extends Model
{
    use StoresUtc;

    protected $fillable = ['attempt_id', 'question_id', 'option_id', 'text', 'client_seq', 'change_count',
        'answered_at', 'is_correct', 'points_awarded'];

    protected function casts(): array
    {
        return ['answered_at' => 'datetime', 'is_correct' => 'boolean', 'points_awarded' => 'decimal:2',
            'client_seq' => 'integer', 'change_count' => 'integer'];
    }
}
