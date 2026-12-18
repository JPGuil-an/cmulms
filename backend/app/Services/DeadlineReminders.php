<?php

namespace App\Services;

use App\Jobs\NotifyCourseStudents;
use App\Models\Activity;

class DeadlineReminders
{
    /** Remind students (who have not finished) about activities due within the reminder window. */
    public function send(): int
    {
        $n = 0;
        Activity::query()->visible()
            ->whereNull('reminded_at')
            ->where('type', '!=', 'attendance') // short windows; students are notified when the session is created
            ->whereBetween('due_at', [now(), now()->addHours(config('lms.reminder_hours'))])
            ->whereHas('course', fn ($c) => $c->where('is_archived', false))
            ->with('course')
            ->chunkById(100, function ($activities) use (&$n) {
                foreach ($activities as $a) {
                    if (Activity::whereKey($a->id)->whereNull('reminded_at')->update(['reminded_at' => now()])) {
                        dispatch(NotifyCourseStudents::forActivityDeadline($a));
                        $n++;
                    }
                }
            });

        return $n;
    }
}
