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
];
