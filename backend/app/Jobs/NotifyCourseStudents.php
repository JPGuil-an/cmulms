<?php

namespace App\Jobs;

use App\Models\Activity;
use App\Models\ActivityProgress;
use App\Models\Course;
use App\Notifications\CourseNotification;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Notification;

/** Sends one in-app notification to every active student of a course. */
class NotifyCourseStudents implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [10, 60];

    /**
     * @param  int|null  $skipDoneActivityId  Skip students who already completed this activity (deadline reminders).
     */
    public function __construct(public int $courseId, public array $payload, public ?int $skipDoneActivityId = null) {}

    public function handle(): void
    {
        $course = Course::find($this->courseId);
        if (! $course) {
            return;
        }

        $students = $course->activeStudents()
            ->when($this->skipDoneActivityId, fn ($q) => $q->whereNotIn('id', ActivityProgress::query()
                ->where('activity_id', $this->skipDoneActivityId)
                ->whereIn('status', ActivityProgress::COMPLETED)->select('user_id')));

        $students->chunkById(200, fn ($chunk) => Notification::sendNow($chunk, new CourseNotification($this->payload)));
    }

    public static function forActivityDeadline(Activity $a): self
    {
        return new self($a->course_id, [
            'kind' => 'deadline',
            'title' => "Due soon: {$a->title}",
            'course_id' => $a->course_id,
            'course_code' => $a->course->code,
            'activity_id' => $a->id,
            'due_at' => $a->due_at?->toIso8601String(),
            'url' => "/courses/{$a->course_id}?tab=activities",
        ], $a->id);
    }
}
