<?php

namespace App\Policies;

use App\Models\Quiz;
use App\Models\User;

class QuizPolicy
{
    /** Staff always; students only once it is published, in a course they are enrolled in. */
    public function view(User $user, Quiz $quiz): bool
    {
        if ($user->can('manage', $quiz->course)) {
            return true;
        }

        return $quiz->is_published && $user->can('view', $quiz->course);
    }

    public function manage(User $user, Quiz $quiz): bool
    {
        return $user->can('manage', $quiz->course);
    }

    public function take(User $user, Quiz $quiz): bool
    {
        return $user->isStudent() && $quiz->is_published && $quiz->course->hasActiveStudent($user);
    }
}
