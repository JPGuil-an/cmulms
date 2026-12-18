<?php

namespace App\Policies;

use App\Models\Assignment;
use App\Models\User;

class AssignmentPolicy
{
    public function view(User $user, Assignment $assignment): bool
    {
        if ($user->can('manage', $assignment->course)) {
            return true;
        }

        return $assignment->is_published && $user->can('view', $assignment->course);
    }

    public function manage(User $user, Assignment $assignment): bool
    {
        return $user->can('manage', $assignment->course);
    }

    public function submit(User $user, Assignment $assignment): bool
    {
        return $user->isStudent() && $assignment->is_published && $assignment->course->hasActiveStudent($user);
    }
}
