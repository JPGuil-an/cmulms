<?php

namespace App\Policies;

use App\Models\Activity;
use App\Models\User;

class ActivityPolicy
{
    public function view(User $user, Activity $activity): bool
    {
        if ($user->can('manage', $activity->course)) {
            return true;
        }

        return $user->can('view', $activity->course) && $activity->isVisible();
    }

    /** Students may only report progress on self-reported types (readings), in courses they are enrolled in. */
    public function progress(User $user, Activity $activity): bool
    {
        return $user->isStudent()
            && in_array($activity->type, Activity::SELF_REPORTED, true)
            && $activity->course->hasActiveStudent($user)
            && $activity->isVisible();
    }
}
