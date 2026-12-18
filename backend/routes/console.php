<?php

use App\Services\DeadlineReminders;
use App\Services\PostService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('lms:publish-scheduled-posts', function (PostService $posts) {
    $this->info('Notified for '.$posts->publishScheduled().' post(s).');
})->purpose('Send notifications for scheduled posts whose publish time has passed');

Artisan::command('lms:deadline-reminders', function (DeadlineReminders $reminders) {
    $this->info('Reminders sent for '.$reminders->send().' activity(ies).');
})->purpose('Remind students about activities due soon');

Schedule::command('lms:publish-scheduled-posts')->everyMinute()->withoutOverlapping();
Schedule::command('lms:deadline-reminders')->everyFiveMinutes()->withoutOverlapping();
