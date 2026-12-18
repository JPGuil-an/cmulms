<?php

namespace App\Policies;

use App\Models\Attempt;
use App\Models\User;

class AttemptPolicy
{
    public function view(User $user, Attempt $attempt): bool
    {
        return $attempt->user_id === $user->id || $user->can('manage', $attempt->quiz->course);
    }

    /** Only the student who owns the attempt may answer, send events or submit it. */
    public function work(User $user, Attempt $attempt): bool
    {
        return $attempt->user_id === $user->id;
    }

    public function manage(User $user, Attempt $attempt): bool
    {
        return $user->can('manage', $attempt->quiz->course);
    }
}
