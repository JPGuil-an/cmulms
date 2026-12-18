<?php

namespace App\Policies;

use App\Models\Course;
use App\Models\User;

class CoursePolicy
{
    public function before(User $user): ?bool
    {
        return $user->isAdmin() ? true : null;
    }

    public function viewAny(User $user): bool
    {
        return true; // list is scoped by Course::visibleTo
    }

    public function view(User $user, Course $course): bool
    {
        return $user->isTeacher() ? $course->isTaughtBy($user) : $course->hasActiveStudent($user);
    }

    public function create(User $user): bool
    {
        return $user->isTeacher();
    }

    public function update(User $user, Course $course): bool
    {
        return $user->isTeacher() && $course->teacher_id === $user->id;
    }

    public function delete(User $user, Course $course): bool
    {
        return $this->update($user, $course);
    }

    /** Enrol/unenrol, roster, import into, post, create activities. */
    public function manage(User $user, Course $course): bool
    {
        return $user->isTeacher() && $course->isTaughtBy($user);
    }
}
