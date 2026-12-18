<?php

namespace App\Policies;

use App\Models\ImportBatch;
use App\Models\User;

class ImportBatchPolicy
{
    public function create(User $user): bool
    {
        return $user->isAdmin() || $user->isTeacher();
    }

    public function view(User $user, ImportBatch $batch): bool
    {
        return $user->isAdmin() || $batch->user_id === $user->id;
    }

    public function confirm(User $user, ImportBatch $batch): bool
    {
        return $batch->user_id === $user->id || $user->isAdmin();
    }
}
