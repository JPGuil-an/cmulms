<?php

namespace App\Services;

use App\Models\Attempt;
use App\Models\AttemptAnswer;
use App\Models\AttemptQuestion;
use App\Models\Question;
use App\Models\QuestionOption;
use App\Models\Quiz;

/**
 * Classical item analysis over each student's first graded attempt (later attempts are
 * influenced by having seen the questions). Because every student gets a random draw, each
 * question is analysed over the attempts that contained it.
 *
 * - Difficulty index p: share of those attempts that answered it correctly (higher = easier).
 * - Discrimination D: p among the top 27 % of those attempts (by score %) minus p among the
 *   bottom 27 %. Needs at least 4 attempts; below that it is null.
 */
class ItemAnalysis
{
    public static function forQuiz(Quiz $quiz): array
    {
        $first = Attempt::where('quiz_id', $quiz->id)->where('status', 'graded')
            ->orderBy('attempt_no')->get()->unique('user_id')->keyBy('id');
        $pct = $first->map(fn ($a) => (float) $a->max_score > 0 ? (float) $a->score / (float) $a->max_score : 0.0);

        $aqs = AttemptQuestion::whereIn('attempt_id', $first->keys())->get()->groupBy('question_id');
        $answers = AttemptAnswer::whereIn('attempt_id', $first->keys())->get()
            ->groupBy('question_id')->map(fn ($g) => $g->keyBy('attempt_id'));
        $questions = Question::withTrashed()->whereIn('id', $aqs->keys())->get()->keyBy('id');
        $options = QuestionOption::whereIn('question_id', $aqs->keys())->orderBy('position')->get()->groupBy('question_id');

        $items = $aqs->map(function ($rows, $qid) use ($answers, $questions, $options, $pct) {
            $mine = $answers->get($qid, collect());
            $correct = fn ($attemptId) => (bool) $mine->get($attemptId)?->is_correct;
            $ids = $rows->pluck('attempt_id');
            $n = $ids->count();
            $right = $ids->filter($correct)->count();

            $discrimination = null;
            if ($n >= 4) {
                $ranked = $ids->sortByDesc(fn ($id) => $pct[$id])->values();
                $k = max(1, (int) round($n * 0.27));
                $upper = $ranked->take($k)->filter($correct)->count() / $k;
                $lower = $ranked->reverse()->take($k)->filter($correct)->count() / $k;
                $discrimination = round($upper - $lower, 2);
            }

            $counts = $mine->whereNotNull('option_id')->countBy('option_id');
            $q = $questions->get($qid);

            return [
                'question_id' => $qid,
                'body' => $q?->body,
                'type' => $q?->type,
                'deleted' => (bool) $q?->trashed(),
                'attempts' => $n,
                'correct' => $right,
                'difficulty' => $n ? round($right / $n, 2) : null,
                'discrimination' => $discrimination,
                'unanswered' => $n - $counts->sum(),
                'options' => $options->get($qid, collect())->map(fn ($o) => [
                    'id' => $o->id, 'body' => $o->body, 'is_correct' => $o->is_correct, 'count' => $counts->get($o->id, 0),
                ])->values(),
            ];
        })->sortBy([['difficulty', 'asc'], ['question_id', 'asc']])->values();

        $scores = $first->map(fn ($a) => (float) $a->score)->sort()->values();

        return [
            'basis' => 'first_graded_attempt',
            'students' => $first->count(),
            'score' => $scores->isEmpty() ? null : [
                'mean' => round($scores->avg(), 2),
                'median' => round($scores->median(), 2),
                'min' => $scores->first(),
                'max' => $scores->last(),
                'mean_percent' => round($pct->avg() * 100, 1),
            ],
            'items' => $items,
        ];
    }
}
