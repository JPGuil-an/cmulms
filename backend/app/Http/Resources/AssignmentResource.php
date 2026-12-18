<?php

namespace App\Http\Resources;

use App\Models\Assignment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Assignment */
class AssignmentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $now = now();

        return [
            'id' => $this->id,
            'course_id' => $this->course_id,
            'title' => $this->title,
            'instructions' => $this->instructions,
            'due_at' => $this->due_at?->toIso8601String(),
            'closes_at' => $this->closesAt()?->toIso8601String(),
            'late_policy' => $this->latePolicy(),
            'max_points' => (float) $this->max_points,
            'allow_resubmit' => $this->allow_resubmit,
            'max_files' => $this->max_files,
            'grade_category_id' => $this->grade_category_id,
            'is_published' => $this->is_published,
            'published_at' => $this->published_at?->toIso8601String(),
            'is_open' => $this->acceptsSubmissionsAt($now),
            'is_past_due' => $this->due_at !== null && $now->gt($this->due_at),
            'accepted_extensions' => config('lms.assignments.extensions'),
            'max_file_mb' => round(config('lms.assignments.max_kb') / 1024),
            $this->mergeWhen(isset($this->submitted_count), fn () => [
                'submitted_count' => (int) $this->submitted_count,
                'graded_count' => (int) $this->graded_count,
            ]),
            'can' => ['manage' => (bool) $request->user()?->can('manage', $this->resource),
                'submit' => (bool) $request->user()?->can('submit', $this->resource)],
            'my_submission' => $this->when($this->relationLoaded('mySubmission'),
                fn () => $this->mySubmission ? new SubmissionResource($this->mySubmission) : null),
        ];
    }
}
