<?php

namespace App\Http\Resources;

use App\Models\Course;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Course */
class CourseResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $user = $request->user();

        return [
            'id' => $this->id,
            'code' => $this->code,
            'title' => $this->title,
            'description' => $this->description,
            'is_archived' => $this->is_archived,
            'term' => new TermResource($this->whenLoaded('term')),
            'teacher' => new UserResource($this->whenLoaded('teacher')),
            'co_teachers' => UserResource::collection($this->whenLoaded('coTeachers')),
            'sections' => SectionResource::collection($this->whenLoaded('sections')),
            'students_count' => $this->whenCounted('enrollments'),
            'can' => [
                'update' => $user?->can('update', $this->resource) ?? false,
                'manage' => $user?->can('manage', $this->resource) ?? false,
            ],
        ];
    }
}
