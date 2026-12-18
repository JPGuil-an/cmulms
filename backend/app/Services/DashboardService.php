<?php

namespace App\Services;

use App\Models\Activity;
use App\Models\ActivityProgress;
use App\Models\Course;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Builds the to-do dashboard. All grouping and "time remaining" figures use the server clock;
 * the client only formats them (it receives server_now to compute a clock offset).
 */
class DashboardService
{
    public function forStudent(User $user): array
    {
        $now = now();
        $soon = $now->copy()->addHours(config('lms.dashboard.due_soon_hours'));

        $activities = Activity::query()->visible()
            ->whereHas('course', fn ($c) => $c->where('is_archived', false)
                ->whereHas('enrollments', fn ($e) => $e->where('user_id', $user->id)->where('status', 'active')))
            ->with(['course:id,code,title', 'progress' => fn ($q) => $q->where('user_id', $user->id)])
            ->get();

        $groups = ['overdue' => [], 'due_soon' => [], 'upcoming' => [], 'completed' => []];
        foreach ($activities as $a) {
            $p = $a->progress->first();
            $item = $this->item($a, $p, $now);
            $group = match (true) {
                $p && in_array($p->status, ActivityProgress::COMPLETED, true) => 'completed',
                $a->due_at && $a->due_at->lt($now) => 'overdue',
                $a->due_at && $a->due_at->lte($soon) => 'due_soon',
                default => 'upcoming',
            };
            if ($group === 'overdue') {
                $item['status'] = $p?->status === 'in_progress' ? 'in_progress' : 'missed';
            }
            $groups[$group][] = $item;
        }

        $byDue = fn ($a, $b) => [$a['due_at'] === null, $a['due_at']] <=> [$b['due_at'] === null, $b['due_at']];
        usort($groups['overdue'], fn ($a, $b) => $byDue($b, $a)); // most recently overdue first
        usort($groups['due_soon'], $byDue);
        usort($groups['upcoming'], $byDue);
        usort($groups['completed'], fn ($a, $b) => strcmp((string) $b['completed_at'], (string) $a['completed_at']));
        $groups['completed'] = array_slice($groups['completed'], 0, config('lms.dashboard.completed_limit'));

        return [
            'server_now' => $now->toIso8601String(),
            'due_soon_hours' => config('lms.dashboard.due_soon_hours'),
            'groups' => $groups,
            'counts' => array_map('count', $groups),
        ];
    }

    /** Teachers and admins: upcoming activities in their courses with completion counts. */
    public function forStaff(User $user): array
    {
        $now = now();
        $courses = Course::visibleTo($user)->where('is_archived', false)
            ->withCount(['enrollments' => fn ($q) => $q->where('status', 'active')])
            ->orderBy('code')->limit(50)->get(['id', 'code', 'title']);

        $activities = Activity::query()
            ->whereIn('course_id', $courses->pluck('id'))
            ->where(fn ($q) => $q->whereNull('due_at')->orWhere('due_at', '>=', $now->copy()->subDays(7)))
            ->with('course:id,code,title')
            ->withCount(['progress as completed_count' => fn ($q) => $q->whereIn('status', ActivityProgress::COMPLETED)])
            ->orderByRaw('due_at is null')->orderBy('due_at')->limit(50)->get();

        $students = $courses->pluck('enrollments_count', 'id');

        return [
            'server_now' => $now->toIso8601String(),
            'courses' => $courses->map(fn ($c) => [
                'id' => $c->id, 'code' => $c->code, 'title' => $c->title, 'students_count' => $c->enrollments_count,
            ])->values(),
            'activities' => $activities->map(fn ($a) => [
                ...$this->item($a, null, $now),
                'completed_count' => $a->completed_count,
                'students_count' => $students[$a->course_id] ?? 0,
            ])->values(),
        ];
    }

    private function item(Activity $a, ?ActivityProgress $p, Carbon $now): array
    {
        return [
            'id' => $a->id,
            'type' => $a->type,
            'title' => $a->title,
            'course' => ['id' => $a->course->id, 'code' => $a->course->code, 'title' => $a->course->title],
            'opens_at' => $a->opens_at?->toIso8601String(),
            'due_at' => $a->due_at?->toIso8601String(),
            'time_limit_minutes' => $a->time_limit_minutes,
            'points' => $a->points,
            'status' => $p->status ?? 'not_started',
            'completed_at' => $p?->completed_at?->toIso8601String(),
            'seconds_remaining' => $a->due_at ? (int) $now->diffInSeconds($a->due_at, false) : null,
            'ref' => $a->ref_type ? ['type' => strtolower(class_basename($a->ref_type)), 'id' => $a->ref_id] : null,
        ];
    }
}
