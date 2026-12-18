<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\Attempt;
use App\Models\AttendanceRecord;
use App\Models\Course;
use App\Models\GradeCategory;
use App\Models\Quiz;
use App\Models\Submission;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Weighted course grades, computed on the server from stored scores.
 *
 * - Columns: published assignments and published quizzes, plus attendance when a category takes it.
 * - A cell counts once it has a grade. A missing grade counts as zero only after the item is past due
 *   (assignment due time, quiz close time); before that, and while a submission awaits grading, it is
 *   left out. "Excused" leaves it out entirely.
 * - Category percent = earned / possible over counted cells. Course percent = weighted mean of the
 *   categories that have at least one counted cell (weights renormalized), so an empty category does
 *   not drag the grade down early in the term.
 * - Without categories, the course percent is total earned / total possible.
 * - Student view: quiz scores the quiz does not release yet are hidden and left out of the total.
 */
class Gradebook
{
    public const UNCATEGORIZED = 'none';

    public function __construct(private Course $course) {}

    /** @return array{categories: array, items: array, rows: array} */
    public function build(?User $only = null, bool $studentView = false): array
    {
        $now = now();
        $categories = $this->course->gradeCategories()->get();
        $students = $only ? collect([$only]) : $this->course->activeStudents()->orderBy('last_name')->orderBy('first_name')->get();
        $ids = $students->pluck('id');

        $assignments = $this->course->assignments()->where('is_published', true)->orderByRaw('due_at is null')->orderBy('due_at')->get();
        $quizzes = $this->course->quizzes()->where('is_published', true)->orderByRaw('closes_at is null')->orderBy('closes_at')->get();

        $subs = Submission::whereIn('assignment_id', $assignments->pluck('id'))->whereIn('user_id', $ids)->get()
            ->groupBy(fn ($s) => $s->assignment_id.':'.$s->user_id);
        $attempts = Attempt::whereIn('quiz_id', $quizzes->pluck('id'))->whereIn('user_id', $ids)->where('status', 'graded')
            ->get(['id', 'quiz_id', 'user_id', 'attempt_no', 'status', 'score', 'max_score'])
            ->groupBy(fn ($a) => $a->quiz_id.':'.$a->user_id);

        $items = [];
        foreach ($assignments as $a) {
            $items[] = ['key' => "a{$a->id}", 'type' => 'assignment', 'id' => $a->id, 'title' => $a->title,
                'max_points' => (float) $a->max_points, 'category_id' => $a->grade_category_id, 'due_at' => $a->due_at?->toIso8601String(),
                'past_due' => $a->due_at !== null && $now->gt($a->due_at), 'model' => $a];
        }
        foreach ($quizzes as $q) {
            $items[] = ['key' => "q{$q->id}", 'type' => 'quiz', 'id' => $q->id, 'title' => $q->title,
                'max_points' => round($q->totalPoints(), 2), 'category_id' => $q->grade_category_id, 'due_at' => $q->closes_at?->toIso8601String(),
                'past_due' => $q->closes_at !== null && $now->gt($q->closes_at), 'model' => $q];
        }

        $attendance = $categories->firstWhere('includes_attendance', true) ? $this->attendanceRates($ids) : null;

        $rows = [];
        foreach ($students as $student) {
            $cells = [];
            foreach ($items as $item) {
                $cells[$item['key']] = $item['type'] === 'assignment'
                    ? $this->assignmentCell($item, $subs->get($item['id'].':'.$student->id)?->first())
                    : $this->quizCell($item, $attempts->get($item['id'].':'.$student->id), $studentView);
            }
            $rows[] = ['student' => ['id' => $student->id, 'id_number' => $student->id_number, 'full_name' => $student->full_name],
                'cells' => $cells, ...$this->totals($categories, $items, $cells, $attendance[$student->id] ?? null)];
        }

        return [
            'categories' => $categories->map(fn (GradeCategory $c) => ['id' => $c->id, 'name' => $c->name, 'weight' => (float) $c->weight,
                'includes_attendance' => $c->includes_attendance])->values()->all(),
            'items' => array_map(fn ($i) => collect($i)->except('model')->all(), $items),
            'rows' => $rows,
        ];
    }

    private function assignmentCell(array $item, ?Submission $s): array
    {
        if ($s?->graded_at) {
            return ['score' => (float) $s->final_score, 'max' => $item['max_points'], 'status' => 'graded', 'counted' => true,
                'is_late' => $s->is_late, 'submitted_at' => $s->submitted_at?->toIso8601String()];
        }
        if ($s?->submitted_at) {
            return ['score' => null, 'max' => $item['max_points'], 'status' => 'submitted', 'counted' => false,
                'is_late' => $s->is_late, 'submitted_at' => $s->submitted_at->toIso8601String()];
        }

        return $item['past_due']
            ? ['score' => 0.0, 'max' => $item['max_points'], 'status' => 'missing', 'counted' => true]
            : ['score' => null, 'max' => $item['max_points'], 'status' => 'not_submitted', 'counted' => false];
    }

    private function quizCell(array $item, ?Collection $graded, bool $studentView): array
    {
        /** @var Quiz $quiz */
        $quiz = $item['model'];
        if ($studentView && ! $quiz->scoreReleased()) {
            return ['score' => null, 'max' => $item['max_points'], 'status' => $graded?->isNotEmpty() ? 'hidden' : 'not_submitted', 'counted' => false];
        }
        if ($graded && $graded->isNotEmpty()) {
            // Points on each student's own paper (pools can mix point values); the kept attempt's maximum.
            $max = (float) $graded->sortByDesc('attempt_no')->first()->max_score ?: $item['max_points'];

            return ['score' => AttemptService::keptScore($quiz, $graded), 'max' => $max, 'status' => 'graded', 'counted' => true];
        }

        return $item['past_due']
            ? ['score' => 0.0, 'max' => $item['max_points'], 'status' => 'missing', 'counted' => true]
            : ['score' => null, 'max' => $item['max_points'], 'status' => 'not_submitted', 'counted' => false];
    }

    /** @return array<int, array{attended: float, sessions: int}> */
    private function attendanceRates(Collection $ids): array
    {
        $credit = (float) config('lms.grades.late_attendance_credit');
        $records = AttendanceRecord::query()
            ->whereIn('attendance_session_id', $this->course->attendanceSessions()->whereNotNull('finalized_at')->select('id'))
            ->whereIn('user_id', $ids)->where('status', '!=', 'excused')
            ->get(['user_id', 'status'])->groupBy('user_id');

        return $records->map(fn ($r) => [
            'attended' => $r->where('status', 'present')->count() + $credit * $r->where('status', 'late')->count(),
            'sessions' => $r->count(),
        ])->all();
    }

    private function totals(Collection $categories, array $items, array $cells, ?array $attendance): array
    {
        $sum = fn (array $keys) => array_reduce($keys, function ($c, $k) use ($cells) {
            $cell = $cells[$k];

            return $cell['counted'] ? [$c[0] + $cell['score'], $c[1] + $cell['max']] : $c;
        }, [0.0, 0.0]);

        if ($categories->isEmpty()) {
            [$earned, $possible] = $sum(array_column($items, 'key'));

            return ['categories' => [], 'percent' => $possible > 0 ? round($earned / $possible * 100, 2) : null,
                'earned' => round($earned, 2), 'possible' => round($possible, 2)];
        }

        $byCat = [];
        $weighted = 0.0;
        $weights = 0.0;
        foreach ($categories as $cat) {
            [$earned, $possible] = $sum(array_column(array_filter($items, fn ($i) => $i['category_id'] === $cat->id), 'key'));
            if ($cat->includes_attendance && $attendance && $attendance['sessions'] > 0) {
                // Attendance counts as one more item worth 100 points in this category.
                $earned += $attendance['attended'] / $attendance['sessions'] * 100;
                $possible += 100;
            }
            $pct = $possible > 0 ? $earned / $possible * 100 : null;
            $byCat[$cat->id] = $pct !== null ? round($pct, 2) : null;
            if ($pct !== null) {
                $weighted += $pct * (float) $cat->weight;
                $weights += (float) $cat->weight;
            }
        }

        return ['categories' => $byCat, 'percent' => $weights > 0 ? round($weighted / $weights, 2) : null,
            'attendance' => $attendance ? ['attended' => round($attendance['attended'], 2), 'sessions' => $attendance['sessions']] : null];
    }
}
