<?php

return [
    // Display / business timezone. The app and database run in UTC (see docs/DECISIONS.md).
    'timezone' => env('LMS_TIMEZONE', 'Asia/Manila'),

    'login' => [
        'max_attempts' => (int) env('LMS_LOGIN_MAX_ATTEMPTS', 3),
        'lockout_minutes' => (int) env('LMS_LOGIN_LOCKOUT_MINUTES', 15),
    ],

    'password_min_length' => 8,

    // random | pattern
    'default_password_mode' => env('LMS_DEFAULT_PASSWORD_MODE', 'random'),

    // last_activity_at is written at most once per this many seconds per user.
    'activity_throttle_seconds' => (int) env('LMS_ACTIVITY_THROTTLE_SECONDS', 60),

    'imports' => [
        'max_rows' => (int) env('LMS_IMPORT_MAX_ROWS', 5000),
        'disk' => env('LMS_PRIVATE_DISK', 'local'),
    ],

    'api_rate_per_minute' => (int) env('LMS_API_RATE_PER_MINUTE', 120),

    'attachments' => [
        'disk' => env('LMS_PRIVATE_DISK', 'local'),
        'max_kb' => (int) env('LMS_ATTACHMENT_MAX_KB', 25600),
        'mimes' => ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp', 'ods', 'txt', 'csv',
            'zip', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'mp3', 'sql', 'json'],
    ],

    'dashboard' => [
        // Undone activities due within this many hours are "Due soon".
        'due_soon_hours' => (int) env('LMS_DUE_SOON_HOURS', 72),
        'completed_limit' => 20,
    ],

    // Students get a reminder this many hours before an activity is due.
    'reminder_hours' => (int) env('LMS_REMINDER_HOURS', 24),
];
