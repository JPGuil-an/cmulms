<?php

namespace App\Http\Resources;

use App\Models\Quiz;
use App\Services\AttemptService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Quiz */
class QuizResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $user = $request->user();
        $manage = $user->can('manage', $this->resource);

        return [
            'id' => $this->id,
            'course_id' => $this->course_id,
            'title' => $this->title,
            'instructions' => $this->instructions,
            'opens_at' => $this->opens_at?->toIso8601String(),
            'closes_at' => $this->closes_at?->toIso8601String(),
            'time_limit_minutes' => $this->time_limit_minutes,
            'max_attempts' => $this->max_attempts,
            'scoring_method' => $this->scoring_method,
            'shuffle_questions' => $this->shuffle_questions,
            'shuffle_options' => $this->shuffle_options,
            'camera_required' => $this->camera_required,
            'fullscreen_required' => $this->fullscreen_required,
            'desktop_only' => $this->desktop_only,
            'violation_policy' => $this->violation_policy,
            'violation_threshold' => $this->violation_threshold,
            'review_settings' => $this->review(),
            'disclosure_version' => $this->disclosure_version,
            'is_published' => $this->is_published,
            'state' => $this->state(),
            'grade_category_id' => $this->grade_category_id,
            'question_count' => (int) $this->rules->sum('pick_count'),
            'total_points' => $this->when($manage, fn () => $this->totalPoints()),
            'rules' => $this->when($manage, fn () => $this->rules->map(fn ($r) => [
                'pool_id' => $r->pool_id, 'pool_name' => $r->pool?->name, 'pick_count' => $r->pick_count,
                'points_override' => $r->points_override, 'available' => $r->pool ? $r->pool->questions()->count() : 0,
            ])),
            'attempts_count' => $this->when($manage, fn () => $this->attempts()->count()),
            'my' => $this->when($user->isStudent(), fn () => $this->mine($user)),
            'can' => ['manage' => $manage, 'take' => $user->can('take', $this->resource)],
        ];
    }

    private function mine($user): array
    {
        $attempts = $this->attempts()->where('user_id', $user->id)->orderBy('attempt_no')->get();
        $showScore = match ($this->review()['show_score']) {
            'immediately' => true,
            'after_close' => $this->state() === 'closed',
            default => false,
        };

        return [
            'attempts_used' => $attempts->count(),
            'attempts_allowed' => $this->attemptsAllowedFor($user),
            'in_progress_attempt_id' => $attempts->firstWhere('status', 'in_progress')?->id,
            'kept_score' => $showScore ? AttemptService::keptScore($this->resource, $attempts) : null,
            'attempts' => $attempts->map(fn ($a) => [
                'id' => $a->id, 'attempt_no' => $a->attempt_no, 'status' => $a->status,
                'started_at' => $a->started_at->toIso8601String(), 'submitted_at' => $a->submitted_at?->toIso8601String(),
                'submit_type' => $a->submit_type,
                'score' => $showScore ? $a->score : null, 'max_score' => $a->max_score,
            ]),
        ];
    }
}
