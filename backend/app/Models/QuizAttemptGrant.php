<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class QuizAttemptGrant extends Model
{
    protected $fillable = ['quiz_id', 'user_id', 'extra_attempts'];
}
