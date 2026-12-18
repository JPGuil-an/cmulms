<?php

namespace App\Notifications;

use Illuminate\Notifications\Notification;

/**
 * In-app (database) notification for course events. Delivery is batched by
 * App\Jobs\NotifyCourseStudents, so this class itself is not queued.
 *
 * kind: announcement | material | activity | deadline | attendance
 */
class CourseNotification extends Notification
{
    public function __construct(public array $payload) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        return $this->payload;
    }

    public function databaseType(object $notifiable): string
    {
        return 'course.'.$this->payload['kind'];
    }
}
