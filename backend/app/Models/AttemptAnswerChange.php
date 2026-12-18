<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AttemptAnswerChange extends Model
{
    public $timestamps = false;

    protected $fillable = ['attempt_id', 'question_id', 'option_id', 'client_seq', 'saved_at'];

    protected function casts(): array
    {
        return ['saved_at' => 'datetime', 'client_seq' => 'integer'];
    }
}
