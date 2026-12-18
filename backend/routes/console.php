<?php

use App\Services\AttendanceService;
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

Artisan::command('lms:finalize-attendance', function (AttendanceService $attendance) {
    $this->info('Finalized '.$attendance->finalizeDue().' attendance session(s).');
})->purpose('Mark students absent once an attendance session has closed');

Artisan::command('lms:purge-attendance-photos', function (AttendanceService $attendance) {
    $this->info('Deleted '.$attendance->purgePhotos().' attendance photo(s) past retention.');
})->purpose('Delete attendance photos older than the retention period (records are kept)');

Schedule::command('lms:publish-scheduled-posts')->everyMinute()->withoutOverlapping();
Schedule::command('lms:deadline-reminders')->everyFiveMinutes()->withoutOverlapping();
Schedule::command('lms:finalize-attendance')->everyMinute()->withoutOverlapping();
Schedule::command('lms:purge-attendance-photos')->dailyAt('02:30')->withoutOverlapping();
