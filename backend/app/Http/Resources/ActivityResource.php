<?php

namespace App\Http\Resources;

use App\Models\Activity;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Activity */
class ActivityResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $mine = $this->relationLoaded('progress') ? $this->progress->firstWhere('user_id', $request->user()?->id) : null;

        return [
            'id' => $this->id,
            'course_id' => $this->course_id,
            'type' => $this->type,
            'title' => $this->title,
            'visible_at' => $this->visible_at?->toIso8601String(),
            'opens_at' => $this->opens_at?->toIso8601String(),
            'due_at' => $this->due_at?->toIso8601String(),
            'time_limit_minutes' => $this->time_limit_minutes,
            'points' => $this->points,
            'ref' => $this->ref_type ? ['type' => strtolower(class_basename($this->ref_type)), 'id' => $this->ref_id] : null,
            'my_status' => $this->when($request->user()?->isStudent(), fn () => $mine->status ?? 'not_started'),
            'my_completed_at' => $this->when($request->user()?->isStudent(), fn () => $mine?->completed_at?->toIso8601String()),
            'completed_count' => $this->whenHas('completed_count'),
        ];
    }
}
