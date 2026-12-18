<?php

namespace App\Policies;

use App\Models\QuestionPool;
use App\Models\User;

class QuestionPoolPolicy
{
    public function manage(User $user, QuestionPool $pool): bool
    {
        return $user->can('manage', $pool->course);
    }
}
