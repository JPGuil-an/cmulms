<?php

/*
 * General privacy notice (RA 10173, Data Privacy Act of 2012). Shown on first sign-in and on the
 * Privacy page; each acknowledgement is stored in consent_logs with the version and IP.
 * Bump `version` when the wording changes: everyone is asked to read it again.
 *
 * DRAFT: the university Data Protection Officer must review and approve this text before launch.
 */
return [
    'version' => env('LMS_PRIVACY_VERSION', '2026.1'),
    'title' => 'Privacy notice',
    'controller' => env('LMS_PRIVACY_CONTROLLER', 'Central Mindanao University, College of Information Sciences and Computing'),

    'sections' => [
        [
            'heading' => 'What we collect and why',
            'rows' => [
                ['data' => 'Name, ID number, email, role, sections and courses', 'purpose' => 'To run your classes: enrolment, class lists, notifications.', 'retention' => 'While you are a student or staff member, then per university records policy.'],
                ['data' => 'Password (stored only as a one-way hash), sign-in times, failed sign-in count', 'purpose' => 'Account security and lockout after repeated failed sign-ins.', 'retention' => 'While the account exists.'],
                ['data' => 'Posts, comments, submissions and files you upload', 'purpose' => 'Class work, grading and feedback.', 'retention' => 'While the course exists in the system.'],
                ['data' => 'Grades, quiz answers and scores', 'purpose' => 'Assessment and your academic record.', 'retention' => 'Per university academic records policy.'],
                ['data' => 'Attendance records, including a photo taken when you check in (if the session asks for one)', 'purpose' => 'Verify attendance.', 'retention' => 'Photos are deleted after '.env('LMS_ATTENDANCE_PHOTO_RETENTION_DAYS', 180).' days (about one semester); the present/late/absent record is kept with your grades.'],
                ['data' => 'During exams: IP address, browser and device details, a device fingerprint, focus/tab/full-screen events, copy/paste attempts and, if the quiz uses the camera, camera events such as "no face"', 'purpose' => 'Exam integrity review by your teacher. Shown to you in detail before each exam starts.', 'retention' => 'Deleted one year after the term ends.'],
                ['data' => 'IP address and browser of security-relevant actions (audit log)', 'purpose' => 'Security and investigating disputes.', 'retention' => 'Per university records policy.'],
            ],
        ],
    ],

    'statements' => [
        'Exam camera video is processed only on your device and is never uploaded or stored. Attendance photos are taken only when you press the capture button.',
        'Copy, paste and screenshot blocking during exams are deterrents only. They cannot stop screenshots taken by the operating system or a phone camera.',
        'MAC addresses are not recorded: web browsers cannot read them.',
        'Who can see your data: your teachers see data for the courses they teach; system administrators see data needed to run the system. Other students see only your name on class posts and comments.',
        'Your data is not sold or shared with third parties for marketing.',
        'Files are stored privately on university servers and are served only to signed-in users who are allowed to see them.',
    ],

    'rights' => [
        'Under RA 10173 you have the right to be informed, to access your data, to object, to have inaccurate data corrected, to have data erased or blocked where the law allows, to data portability, to claim damages, and to file a complaint with the National Privacy Commission.',
        'To exercise these rights, contact the Data Protection Officer below.',
    ],

    'dpo_contact' => env('LMS_DPO_CONTACT', 'The university Data Protection Officer (contact details to be confirmed; set LMS_DPO_CONTACT)'),
];
