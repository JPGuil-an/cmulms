<?php

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin User */
class UserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $viewer = $request->user();
        $privileged = $viewer && ($viewer->isAdmin() || $viewer->isTeacher() || $viewer->id === $this->id);

        return [
            'id' => $this->id,
            'id_number' => $this->id_number,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'full_name' => $this->full_name,
            'role' => $this->role->value,
            $this->mergeWhen($privileged, fn () => [
                'email' => $this->email,
                'must_change_password' => $this->must_change_password,
                'is_active' => $this->is_active,
                'locked_until' => $this->locked_until?->toIso8601String(),
                'is_locked' => $this->isLocked(),
                'last_login_at' => $this->last_login_at?->toIso8601String(),
                'last_activity_at' => $this->last_activity_at?->toIso8601String(),
                'privacy_ack_required' => $this->privacy_ack_version !== config('privacy.version'),
                'privacy_ack_at' => $this->privacy_ack_at?->toIso8601String(),
            ]),
        ];
    }
}
