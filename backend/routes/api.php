<?php

use App\Http\Controllers\Api\V1\ActivityController;
use App\Http\Controllers\Api\V1\Admin\AuditLogController;
use App\Http\Controllers\Api\V1\Admin\SectionController;
use App\Http\Controllers\Api\V1\Admin\SystemController;
use App\Http\Controllers\Api\V1\Admin\TermController;
use App\Http\Controllers\Api\V1\Admin\UserController;
use App\Http\Controllers\Api\V1\AssignmentController;
use App\Http\Controllers\Api\V1\AttachmentController;
use App\Http\Controllers\Api\V1\AttemptController;
use App\Http\Controllers\Api\V1\AttendanceRecordController;
use App\Http\Controllers\Api\V1\AttendanceSessionController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CommentController;
use App\Http\Controllers\Api\V1\CourseController;
use App\Http\Controllers\Api\V1\EnrollmentController;
use App\Http\Controllers\Api\V1\GradebookController;
use App\Http\Controllers\Api\V1\LookupController;
use App\Http\Controllers\Api\V1\MeController;
use App\Http\Controllers\Api\V1\PostController;
use App\Http\Controllers\Api\V1\PrivacyController;
use App\Http\Controllers\Api\V1\QuestionController;
use App\Http\Controllers\Api\V1\QuestionPoolController;
use App\Http\Controllers\Api\V1\QuizController;
use App\Http\Controllers\Api\V1\StudentImportController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->name('api.v1.')->group(function () {
    Route::get('health', function () {
        try {
            DB::select('select 1');
            $db = 'ok';
        } catch (Throwable) {
            $db = 'down';
        }

        return response()->json(['status' => $db === 'ok' ? 'ok' : 'degraded', 'db' => $db, 'server_now' => now()->toIso8601String()],
            $db === 'ok' ? 200 : 503);
    })->middleware('throttle:60,1')->name('health');

    Route::get('privacy', [PrivacyController::class, 'notice'])->middleware('throttle:60,1')->name('privacy.notice');

    // Login is throttled by LoginThrottle (3 per id_number|ip); this is a coarse per-IP flood guard.
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:login-ip')->name('auth.login');

    // Exam autosave and event batches: a separate, higher rate limit (SPEC §7).
    Route::middleware(['auth:sanctum', 'throttle:exam', 'password.changed', 'privacy.ack'])->group(function () {
        Route::put('attempts/{attempt}/answers/{question}', [AttemptController::class, 'answer'])->whereNumber('question')->name('attempts.answer');
        Route::post('attempts/{attempt}/events', [AttemptController::class, 'events'])->name('attempts.events');
    });

    Route::middleware(['auth:sanctum', 'throttle:api', 'password.changed', 'privacy.ack', 'track.activity'])->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout'])->name('auth.logout');
        Route::post('privacy/acknowledge', [PrivacyController::class, 'acknowledge'])->name('privacy.acknowledge');
        Route::get('me/consents', [PrivacyController::class, 'history'])->name('me.consents');
        Route::get('auth/me', [AuthController::class, 'me'])->name('auth.me');
        Route::post('auth/change-password', [AuthController::class, 'changePassword'])->name('auth.change-password');

        // Courses and enrollment
        Route::apiResource('courses', CourseController::class);
        Route::post('courses/{course}/enroll', [EnrollmentController::class, 'store'])->name('courses.enroll');
        Route::delete('courses/{course}/enrollments/{user}', [EnrollmentController::class, 'destroy'])->name('courses.unenroll');
        Route::get('courses/{course}/roster', [EnrollmentController::class, 'roster'])->name('courses.roster');

        // Class space
        Route::get('courses/{course}/posts', [PostController::class, 'index'])->name('posts.index');
        Route::post('courses/{course}/posts', [PostController::class, 'store'])->name('posts.store');
        Route::get('posts/{post}', [PostController::class, 'show'])->name('posts.show');
        Route::patch('posts/{post}', [PostController::class, 'update'])->name('posts.update');
        Route::delete('posts/{post}', [PostController::class, 'destroy'])->name('posts.destroy');
        Route::post('posts/{post}/attachments', [AttachmentController::class, 'store'])->name('attachments.store');
        Route::get('attachments/{attachment}/download', [AttachmentController::class, 'download'])->name('attachments.download');
        Route::delete('attachments/{attachment}', [AttachmentController::class, 'destroy'])->name('attachments.destroy');
        Route::get('posts/{post}/comments', [CommentController::class, 'index'])->name('comments.index');
        Route::post('posts/{post}/comments', [CommentController::class, 'store'])->middleware('throttle:20,1')->name('comments.store');
        Route::delete('comments/{comment}', [CommentController::class, 'destroy'])->name('comments.destroy');

        // Attendance
        Route::get('courses/{course}/attendance-sessions', [AttendanceSessionController::class, 'index'])->name('attendance.index');
        Route::post('courses/{course}/attendance-sessions', [AttendanceSessionController::class, 'store'])->name('attendance.store');
        Route::get('attendance-sessions/{session}', [AttendanceSessionController::class, 'show'])->name('attendance.show');
        Route::patch('attendance-sessions/{session}', [AttendanceSessionController::class, 'update'])->name('attendance.update');
        Route::delete('attendance-sessions/{session}', [AttendanceSessionController::class, 'destroy'])->name('attendance.destroy');
        Route::post('attendance-sessions/{session}/code/regenerate', [AttendanceSessionController::class, 'regenerateCode'])->name('attendance.code');
        Route::post('attendance-sessions/{session}/verify-code', [AttendanceSessionController::class, 'verifyCode'])
            ->middleware('throttle:'.config('lms.attendance.verify_per_minute').',1')->name('attendance.verify');
        Route::post('attendance-sessions/{session}/submit', [AttendanceSessionController::class, 'submit'])
            ->middleware('throttle:10,1')->name('attendance.submit');
        Route::get('attendance-sessions/{session}/records', [AttendanceSessionController::class, 'records'])->name('attendance.records');
        Route::post('attendance-sessions/{session}/records', [AttendanceRecordController::class, 'store'])->name('attendance-records.store');
        Route::patch('attendance-records/{record}', [AttendanceRecordController::class, 'update'])->name('attendance-records.update');
        Route::get('attendance-records/{record}/photo', [AttendanceRecordController::class, 'photo'])
            ->middleware('signed:relative')->name('attendance-records.photo');

        // Question bank (course staff)
        Route::get('courses/{course}/pools', [QuestionPoolController::class, 'index'])->name('pools.index');
        Route::post('courses/{course}/pools', [QuestionPoolController::class, 'store'])->name('pools.store');
        Route::get('pools/{pool}', [QuestionPoolController::class, 'show'])->name('pools.show');
        Route::patch('pools/{pool}', [QuestionPoolController::class, 'update'])->name('pools.update');
        Route::delete('pools/{pool}', [QuestionPoolController::class, 'destroy'])->name('pools.destroy');
        Route::post('pools/{pool}/questions', [QuestionController::class, 'store'])->name('questions.store');
        Route::patch('questions/{question}', [QuestionController::class, 'update'])->name('questions.update');
        Route::delete('questions/{question}', [QuestionController::class, 'destroy'])->name('questions.destroy');
        Route::post('questions/{question}/duplicate', [QuestionController::class, 'duplicate'])->name('questions.duplicate');
        Route::post('pools/{pool}/import-aiken/preview', [QuestionController::class, 'aikenPreview'])->name('pools.aiken.preview');
        Route::post('pools/{pool}/import-aiken/confirm', [QuestionController::class, 'aikenConfirm'])->name('pools.aiken.confirm');

        // Quizzes
        // Assignments
        Route::get('courses/{course}/assignments', [AssignmentController::class, 'index'])->name('assignments.index');
        Route::post('courses/{course}/assignments', [AssignmentController::class, 'store'])->name('assignments.store');
        Route::get('assignments/{assignment}', [AssignmentController::class, 'show'])->name('assignments.show');
        Route::patch('assignments/{assignment}', [AssignmentController::class, 'update'])->name('assignments.update');
        Route::delete('assignments/{assignment}', [AssignmentController::class, 'destroy'])->name('assignments.destroy');
        Route::post('assignments/{assignment}/submission', [AssignmentController::class, 'submit'])->middleware('throttle:20,1')->name('assignments.submit');
        Route::get('assignments/{assignment}/submissions', [AssignmentController::class, 'submissions'])->name('assignments.submissions');
        Route::put('assignments/{assignment}/grades/{student}', [AssignmentController::class, 'grade'])->name('assignments.grade');
        Route::get('submission-files/{file}/download', [AssignmentController::class, 'downloadFile'])->name('submission-files.download');

        // Gradebook
        Route::get('courses/{course}/grade-categories', [GradebookController::class, 'categories'])->name('grade-categories.index');
        Route::put('courses/{course}/grade-categories', [GradebookController::class, 'saveCategories'])->name('grade-categories.save');
        Route::get('courses/{course}/gradebook', [GradebookController::class, 'show'])->name('gradebook.show');
        Route::get('courses/{course}/gradebook/export.csv', [GradebookController::class, 'export'])->name('gradebook.export');
        Route::get('me/grades', [GradebookController::class, 'mine'])->name('me.grades');

        Route::get('courses/{course}/quizzes', [QuizController::class, 'index'])->name('quizzes.index');
        Route::post('courses/{course}/quizzes', [QuizController::class, 'store'])->name('quizzes.store');
        Route::get('quizzes/{quiz}', [QuizController::class, 'show'])->name('quizzes.show');
        Route::patch('quizzes/{quiz}', [QuizController::class, 'update'])->name('quizzes.update');
        Route::delete('quizzes/{quiz}', [QuizController::class, 'destroy'])->name('quizzes.destroy');
        Route::put('quizzes/{quiz}/pool-rules', [QuizController::class, 'rules'])->name('quizzes.rules');
        Route::get('quizzes/{quiz}/disclosure', [QuizController::class, 'disclosure'])->name('quizzes.disclosure');
        Route::post('quizzes/{quiz}/attempts', [QuizController::class, 'start'])->middleware('throttle:20,1')->name('quizzes.start');
        Route::get('quizzes/{quiz}/attempts', [QuizController::class, 'attempts'])->name('quizzes.attempts');
        Route::post('quizzes/{quiz}/extra-attempt', [QuizController::class, 'extraAttempt'])->name('quizzes.extra-attempt');
        Route::get('quizzes/{quiz}/item-analysis', [QuizController::class, 'itemAnalysis'])->name('quizzes.item-analysis');
        Route::get('quizzes/{quiz}/export.csv', [QuizController::class, 'export'])->name('quizzes.export');
        Route::get('attempts/{attempt}/report', [AttemptController::class, 'report'])->name('attempts.report');
        Route::get('attempts/{attempt}', [AttemptController::class, 'show'])->name('attempts.show');
        Route::post('attempts/{attempt}/submit', [AttemptController::class, 'submit'])->name('attempts.submit');
        Route::post('attempts/{attempt}/extra-time', [AttemptController::class, 'extraTime'])->name('attempts.extra-time');
        Route::post('attempts/{attempt}/reopen', [AttemptController::class, 'reopen'])->name('attempts.reopen');
        Route::post('attempts/{attempt}/force-submit', [AttemptController::class, 'forceSubmit'])->name('attempts.force-submit');

        // Activities, dashboard, notifications
        Route::get('courses/{course}/activities', [ActivityController::class, 'index'])->name('activities.index');
        Route::post('activities/{activity}/progress', [ActivityController::class, 'progress'])->name('activities.progress');
        Route::get('me/dashboard', [MeController::class, 'dashboard'])->name('me.dashboard');
        Route::get('me/notifications', [MeController::class, 'notifications'])->name('me.notifications');
        Route::post('me/notifications/read-all', [MeController::class, 'readAllNotifications'])->name('me.notifications.read-all');
        Route::post('me/notifications/{id}/read', [MeController::class, 'readNotification'])->name('me.notifications.read');

        // Teacher + admin tools
        Route::middleware('role:admin,teacher')->group(function () {
            Route::get('terms', [LookupController::class, 'terms'])->name('lookup.terms');
            Route::get('sections', [LookupController::class, 'sections'])->name('lookup.sections');
            Route::get('students/search', [LookupController::class, 'students'])->name('lookup.students');
            Route::get('teachers', [LookupController::class, 'teachers'])->name('lookup.teachers');

            Route::post('imports/students/preview', [StudentImportController::class, 'preview'])->name('imports.preview');
            Route::post('imports/students/{batch}/confirm', [StudentImportController::class, 'confirm'])->name('imports.confirm');
            Route::get('imports/{batch}', [StudentImportController::class, 'show'])->name('imports.show');
            Route::get('imports/{batch}/errors.csv', [StudentImportController::class, 'errors'])->name('imports.errors');
            Route::get('imports/{batch}/credentials.csv', [StudentImportController::class, 'credentials'])->name('imports.credentials');
        });

        // Admin
        Route::prefix('admin')->name('admin.')->middleware('role:admin')->group(function () {
            Route::apiResource('users', UserController::class)->except('destroy');
            Route::post('users/{user}/unlock', [UserController::class, 'unlock'])->name('users.unlock');
            Route::get('audit-logs', [AuditLogController::class, 'index'])->name('audit-logs.index');
            Route::get('system', [SystemController::class, 'show'])->name('system');
            Route::apiResource('terms', TermController::class);
            Route::apiResource('sections', SectionController::class);
        });
    });
});
