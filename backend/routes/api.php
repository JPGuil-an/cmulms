<?php

use App\Http\Controllers\Api\V1\Admin\AuditLogController;
use App\Http\Controllers\Api\V1\Admin\SectionController;
use App\Http\Controllers\Api\V1\Admin\TermController;
use App\Http\Controllers\Api\V1\Admin\UserController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CourseController;
use App\Http\Controllers\Api\V1\EnrollmentController;
use App\Http\Controllers\Api\V1\LookupController;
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
    })->name('health');

    // Login is throttled by LoginThrottle (3 per id_number|ip); this is a coarse per-IP flood guard.
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:30,1')->name('auth.login');

    Route::middleware(['auth:sanctum', 'throttle:api', 'password.changed', 'track.activity'])->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout'])->name('auth.logout');
        Route::get('auth/me', [AuthController::class, 'me'])->name('auth.me');
        Route::post('auth/change-password', [AuthController::class, 'changePassword'])->name('auth.change-password');

        // Courses and enrollment
        Route::apiResource('courses', CourseController::class);
        Route::post('courses/{course}/enroll', [EnrollmentController::class, 'store'])->name('courses.enroll');
        Route::delete('courses/{course}/enrollments/{user}', [EnrollmentController::class, 'destroy'])->name('courses.unenroll');
        Route::get('courses/{course}/roster', [EnrollmentController::class, 'roster'])->name('courses.roster');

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
            Route::apiResource('terms', TermController::class);
            Route::apiResource('sections', SectionController::class);
        });
    });
});
