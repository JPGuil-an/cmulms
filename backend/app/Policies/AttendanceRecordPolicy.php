<?php

namespace App\Policies;

use App\Models\AttendanceRecord;
use App\Models\User;

class AttendanceRecordPolicy
{
    /** Photos: the course's teachers, admins, and the student who took it. */
    public function viewPhoto(User $user, AttendanceRecord $record): bool
    {
        return $record->user_id === $user->id || $user->can('manage', $record->session->course);
    }

    public function update(User $user, AttendanceRecord $record): bool
    {
        return $user->can('manage', $record->session->course);
    }
}
