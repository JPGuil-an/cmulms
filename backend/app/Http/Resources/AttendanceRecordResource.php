<?php

namespace App\Http\Resources;

use App\Models\AttendanceRecord;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\URL;

/** @mixin AttendanceRecord */
class AttendanceRecordResource extends JsonResource
{
    public bool $staff = false;

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'status' => $this->status,
            'submitted_at' => $this->submitted_at?->toIso8601String(),
            'photo_url' => $this->hasPhoto() ? self::photoUrl($this->resource) : null,
            'photo_purged' => $this->photo_purged_at !== null,
            'ip' => $this->when($this->staff, $this->ip),
            'user_agent' => $this->when($this->staff, $this->user_agent),
            'override' => $this->override_by ? [
                'by' => $this->relationLoaded('overrider') ? $this->overrider?->full_name : null,
                'reason' => $this->override_reason,
                'at' => $this->overridden_at?->toIso8601String(),
            ] : null,
        ];
    }

    public function asStaff(): static
    {
        $this->staff = true;

        return $this;
    }

    /** Relative, short-lived signed URL; the route also requires the session cookie and the policy. */
    public static function photoUrl(AttendanceRecord $r): string
    {
        return URL::temporarySignedRoute('api.v1.attendance-records.photo',
            now()->addMinutes(config('lms.attendance.photo_url_ttl_minutes')), ['record' => $r->id], absolute: false);
    }
}
