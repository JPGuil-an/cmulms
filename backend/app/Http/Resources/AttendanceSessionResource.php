<?php

namespace App\Http\Resources;

use App\Models\AttendanceSession;
use App\Services\AttendanceCode;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin AttendanceSession */
class AttendanceSessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $user = $request->user();
        $manage = $user->can('manage', $this->resource);

        return [
            'id' => $this->id,
            'course_id' => $this->course_id,
            'title' => $this->title,
            'opens_at' => $this->opens_at->toIso8601String(),
            'closes_at' => $this->closes_at->toIso8601String(),
            'late_after' => $this->late_after?->toIso8601String(),
            'requires_code' => $this->requires_code,
            'code_rotates_minutes' => $this->code_rotates_minutes,
            'state' => $this->state(),
            'finalized' => $this->finalized_at !== null,
            'activity_id' => $this->activity_id,
            // Only course staff ever receive the code.
            'code' => $this->when($manage && $this->requires_code && $this->code_secret, function () {
                $c = app(AttendanceCode::class)->current($this->resource);

                return ['value' => $c['code'], 'expires_at' => $c['expires_at']?->toIso8601String()];
            }),
            'counts' => $this->when($manage && isset($this->records_count), fn () => [
                'records' => (int) $this->records_count,
                'present' => (int) $this->present_count,
                'late' => (int) $this->late_count,
                'absent' => (int) $this->absent_count,
                'excused' => (int) $this->excused_count,
            ]),
            'my_record' => $this->when($user->isStudent(), fn () => $this->myRecord ? new AttendanceRecordResource($this->myRecord) : null),
            'can' => ['manage' => $manage, 'check_in' => $user->can('checkIn', $this->resource)],
        ];
    }
}
