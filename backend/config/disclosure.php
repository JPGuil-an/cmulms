<?php

/*
 * Exam data-collection disclosure (SPEC §4.2). Bump `version` whenever the wording changes:
 * quizzes store the version current when they were last saved, and the server refuses to start
 * an attempt unless the student accepted exactly that version.
 *
 * Review with the university Data Protection Officer before launch (RA 10173).
 */
return [
    'version' => env('LMS_DISCLOSURE_VERSION', '2026.2'),

    'title' => 'Before you start: what this exam records',

    'items' => [
        ['data' => 'IP address', 'purpose' => 'Security and audit: to detect unusual access and investigate disputes.'],
        ['data' => 'Browser and device details (user agent, operating system, browser)', 'purpose' => 'To detect if the exam is continued on a different device.'],
        ['data' => 'Device fingerprint (a code computed from browser settings)', 'purpose' => 'To detect device switching during the attempt. It does not identify you outside this system.'],
        ['data' => 'Start and submission date and time (server clock)', 'purpose' => 'Grading and audit: time limits are enforced by the server.'],
        ['data' => 'Your answers and when they were saved', 'purpose' => 'Grading, and to restore your work if your connection drops.'],
        ['data' => 'Tab, window focus and full-screen events', 'purpose' => 'Integrity review: leaving the exam window is logged with the time and how long you were away.'],
        ['data' => 'Copy, paste, right-click and screenshot-key attempts', 'purpose' => 'Integrity review.'],
        ['data' => 'Camera events, if this quiz uses the camera ("no face", "more than one face", "camera off")', 'purpose' => 'Integrity review.'],
    ],

    'statements' => [
        'If this quiz uses the camera, the video is shown only to you and is processed on your own device. It is NOT uploaded or stored on the server. Only the events listed above, with their times, are sent.',
        'Copy, paste and screenshot blocking are deterrents only: a web page cannot stop screenshots taken by your operating system or a photo taken with a phone.',
        'Your MAC address is not recorded. Web browsers cannot read it.',
        'These records are flags for your teacher to review. They are not proof of cheating: notifications and system pop-ups can also cause a focus change.',
        'Who can see these records: your teacher(s) for this course and the system administrators.',
        'Retention: the integrity records above (events, answer-change log, IP address, device details) are deleted one year after the term ends. Your answers and score are kept as part of your academic record.',
        'The full privacy notice, including your rights under the Data Privacy Act of 2012 (RA 10173), is on the Privacy page.',
    ],

    // Placeholder until the university confirms its DPO contact details.
    'dpo_contact' => env('LMS_DPO_CONTACT', 'The university Data Protection Officer (contact details to be confirmed; set LMS_DPO_CONTACT)'),
];
