<?php

return [
    // Display / business timezone. The app and database run in UTC (see docs/DECISIONS.md).
    'timezone' => env('LMS_TIMEZONE', 'Asia/Manila'),

    'login' => [
        'max_attempts' => (int) env('LMS_LOGIN_MAX_ATTEMPTS', 3),
        'lockout_minutes' => (int) env('LMS_LOGIN_LOCKOUT_MINUTES', 15),
        'ip_per_minute' => (int) env('LMS_LOGIN_IP_PER_MINUTE', 120),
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

    'assignments' => [
        'disk' => env('LMS_PRIVATE_DISK', 'local'),
        'max_kb' => (int) env('LMS_SUBMISSION_MAX_KB', 20480),
        // Documents, archives, images and source code. No executables or HTML (served as downloads anyway).
        'extensions' => ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'odt', 'odp', 'ods', 'txt', 'md', 'csv', 'rtf',
            'zip', 'rar', '7z', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'mp3', 'sql', 'json', 'xml',
            'java', 'py', 'c', 'cpp', 'h', 'cs', 'js', 'ts', 'php', 'ipynb', 'drawio'],
    ],

    'grades' => [
        // Attendance category: present and late count as attended; excused sessions are not counted.
        'late_attendance_credit' => 1.0,
    ],

    'retention' => [
        // Exam integrity data (events, answer-change log, IP, user agent, fingerprint) is deleted this many
        // days after the course's term ends (or after the quiz closed, for courses without a term).
        'exam_integrity_days' => (int) env('LMS_EXAM_INTEGRITY_RETENTION_DAYS', 365),
        // Read notifications are deleted after this many days.
        'notification_days' => (int) env('LMS_NOTIFICATION_RETENTION_DAYS', 180),
    ],

    'dashboard' => [
        // Undone activities due within this many hours are "Due soon".
        'due_soon_hours' => (int) env('LMS_DUE_SOON_HOURS', 72),
        'completed_limit' => 20,
    ],

    // Students get a reminder this many hours before an activity is due.
    'reminder_hours' => (int) env('LMS_REMINDER_HOURS', 24),

    'attendance' => [
        'disk' => env('LMS_PRIVATE_DISK', 'local'),
        // A capture token (issued after the code check) is valid this long and only once.
        'token_ttl_minutes' => (int) env('LMS_ATTENDANCE_TOKEN_TTL', 5),
        'photo_max_kb' => 4096,
        'photo_max_side' => 1280, // photos are re-encoded as JPEG, which also drops EXIF/GPS metadata
        // "One semester": photos are deleted this many days after the session closes; the record stays.
        'photo_retention_days' => (int) env('LMS_ATTENDANCE_PHOTO_RETENTION_DAYS', 180),
        'photo_url_ttl_minutes' => 10,
        'verify_per_minute' => 10,
    ],

    'exam' => [
        // Answers arriving up to this many seconds after ends_at are still accepted (network latency).
        'grace_seconds' => (int) env('LMS_EXAM_GRACE_SECONDS', 10),
        'max_events_per_batch' => 100,
        'aiken_max_kb' => 1024,
        'aiken_max_questions' => 500,
        // Leave events (tab hidden, blur, full-screen exit) this close together are one episode.
        'violation_merge_seconds' => 3,
    ],
];
