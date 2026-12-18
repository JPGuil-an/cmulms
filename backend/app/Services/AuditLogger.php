<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

class AuditLogger
{
    /**
     * Record an auditable action. $actor defaults to the authenticated user.
     */
    public static function log(string $action, ?Model $subject = null, array $meta = [], ?User $actor = null): AuditLog
    {
        $request = request();

        return AuditLog::create([
            'user_id' => $actor?->id ?? $request?->user()?->id,
            'action' => $action,
            'subject_type' => $subject ? $subject->getMorphClass() : null,
            'subject_id' => $subject?->getKey(),
            'ip' => $request?->ip(),
            'user_agent' => $request ? mb_substr((string) $request->userAgent(), 0, 1000) : null,
            'meta' => $meta ?: null,
        ]);
    }
}
