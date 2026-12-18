<?php

namespace App\Http\Resources;

use App\Models\Enrollment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Enrollment */
class RosterEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'enrollment_id' => $this->id,
            'status' => $this->status,
            'section' => $this->section?->code,
            'enrolled_at' => $this->created_at?->toIso8601String(),
            'user' => new UserResource($this->user),
        ];
    }
}
