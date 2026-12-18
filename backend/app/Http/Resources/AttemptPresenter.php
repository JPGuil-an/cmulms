<?php

namespace App\Http\Resources;

use App\Models\Attempt;
use App\Models\AttemptAnswer;
use App\Models\QuestionOption;

/**
 * Builds attempt payloads. The student view never contains is_correct for an option until the
 * quiz's review settings allow it; options are always in the order persisted for this attempt.
 */
class AttemptPresenter
{
    public static function forStudent(Attempt $attempt): array
    {
        $quiz = $attempt->quiz;
        $review = $quiz->review();
        $closed = $quiz->state() === 'closed';
        $finished = ! $attempt->isInProgress();
        $showScore = $finished && ($review['show_score'] === 'immediately' || ($review['show_score'] === 'after_close' && $closed));
        $showAnswers = $finished && ($review['show_answers'] === 'immediately' || ($review['show_answers'] === 'after_close' && $closed));

        return [
            ...self::header($attempt),
            'score' => $showScore ? $attempt->score : null,
            'review' => ['score_visible' => $showScore, 'answers_visible' => $showAnswers,
                'show_score' => $review['show_score'], 'show_answers' => $review['show_answers']],
            'questions' => self::questions($attempt, reveal: $showAnswers),
        ];
    }

    /** Teacher view: correct answers, the student, and device details. */
    public static function forStaff(Attempt $attempt): array
    {
        $attempt->loadMissing('user');

        return [
            ...self::header($attempt),
            'score' => $attempt->score,
            'student' => ['id' => $attempt->user->id, 'id_number' => $attempt->user->id_number, 'full_name' => $attempt->user->full_name],
            'device' => [
                'start_ip' => $attempt->start_ip, 'submit_ip' => $attempt->submit_ip,
                'start_user_agent' => $attempt->start_user_agent, 'submit_user_agent' => $attempt->submit_user_agent,
                'start_fingerprint' => $attempt->start_fingerprint, 'submit_fingerprint' => $attempt->submit_fingerprint,
            ],
            'honesty_accepted_at' => $attempt->honesty_accepted_at?->toIso8601String(),
            'disclosure_version' => $attempt->disclosure_version,
            'disclosure_accepted_at' => $attempt->disclosure_accepted_at->toIso8601String(),
            'questions' => self::questions($attempt, reveal: true),
            'events' => $attempt->events()->get()->map(fn ($e) => [
                'type' => $e->type, 'occurred_at' => $e->occurred_at->toIso8601String(),
                'client_at' => $e->client_at?->toIso8601String(), 'duration_ms' => $e->duration_ms, 'meta' => $e->meta,
            ]),
        ];
    }

    private static function header(Attempt $a): array
    {
        $q = $a->quiz;

        return [
            'id' => $a->id,
            'quiz' => [
                'id' => $q->id, 'course_id' => $q->course_id, 'title' => $q->title, 'instructions' => $q->instructions,
                'time_limit_minutes' => $q->time_limit_minutes, 'camera_required' => $q->camera_required,
                'fullscreen_required' => $q->fullscreen_required, 'violation_policy' => $q->violation_policy,
                'violation_threshold' => $q->violation_threshold,
            ],
            'attempt_no' => $a->attempt_no,
            'status' => $a->status,
            'started_at' => $a->started_at->toIso8601String(),
            'ends_at' => $a->ends_at?->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'submit_type' => $a->submit_type,
            'max_score' => $a->max_score,
            'extra_time_seconds' => $a->extra_time_seconds,
            'violation_count' => $a->violation_count,
            'remaining_seconds' => $a->isInProgress() ? $a->remainingSeconds() : null,
            'server_now' => now()->toIso8601String(),
        ];
    }

    private static function questions(Attempt $attempt, bool $reveal): array
    {
        $aqs = $attempt->questions()->with('question')->get();
        $options = QuestionOption::whereIn('question_id', $aqs->pluck('question_id'))->get()->keyBy('id');
        $answers = AttemptAnswer::where('attempt_id', $attempt->id)->get()->keyBy('question_id');
        $graded = $attempt->status === 'graded';

        return $aqs->map(function ($aq) use ($options, $answers, $reveal, $graded) {
            $ans = $answers->get($aq->question_id);

            return [
                'id' => $aq->question_id,
                'position' => $aq->position,
                'type' => $aq->question->type,
                'body' => $aq->question->body,
                'points' => $aq->points,
                'options' => collect($aq->option_order)->map(function ($id) use ($options, $reveal) {
                    $o = $options->get($id);

                    return $o ? ['id' => $o->id, 'body' => $o->body, ...($reveal ? ['is_correct' => $o->is_correct] : [])] : null;
                })->filter()->values(),
                'answer' => $ans ? ['option_id' => $ans->option_id, 'client_seq' => $ans->client_seq] : null,
                // Unanswered questions count as wrong with zero points once graded.
                'result' => $reveal && $graded
                    ? ['is_correct' => (bool) $ans?->is_correct, 'points_awarded' => $ans->points_awarded ?? '0.00']
                    : null,
                'explanation' => $reveal ? $aq->question->explanation : null,
                'change_count' => $reveal ? ($ans->change_count ?? 0) : null,
            ];
        })->all();
    }
}
