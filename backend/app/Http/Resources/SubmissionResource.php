<?php

namespace App\Http\Resources;

use App\Models\Submission;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Submission */
class SubmissionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'assignment_id' => $this->assignment_id,
            'user_id' => $this->user_id,
            'student' => $this->whenLoaded('user', fn () => ['id' => $this->user->id, 'id_number' => $this->user->id_number, 'full_name' => $this->user->full_name]),
            'submitted_at' => $this->submitted_at?->toIso8601String(),
            'is_late' => $this->is_late,
            'late_days' => $this->late_days,
            'penalty_percent' => (float) $this->penalty_percent,
            'text' => $this->text,
            'version' => $this->version,
            'score' => $this->score !== null ? (float) $this->score : null,
            'final_score' => $this->final_score !== null ? (float) $this->final_score : null,
            'feedback' => $this->feedback,
            'graded_at' => $this->graded_at?->toIso8601String(),
            'files' => $this->whenLoaded('files', fn () => $this->files->map(fn ($f) => [
                'id' => $f->id, 'name' => $f->original_name, 'size' => $f->size, 'mime' => $f->mime,
                // Private file: served only by an authorized endpoint as a download.
                'url' => "/api/v1/submission-files/{$f->id}/download",
            ])),
        ];
    }
}
