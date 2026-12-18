<?php

namespace App\Policies;

use App\Models\AttendanceSession;
use App\Models\User;

class AttendanceSessionPolicy
{
    public function view(User $user, AttendanceSession $session): bool
    {
        return $user->can('view', $session->course);
    }

    /** Edit, delete, see the code and the roster, override statuses. */
    public function manage(User $user, AttendanceSession $session): bool
    {
        return $user->can('manage', $session->course);
    }

    public function checkIn(User $user, AttendanceSession $session): bool
    {
        return $user->isStudent() && $session->course->hasActiveStudent($user);
    }
}
