<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('terms', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('school_year', 16);          // e.g. 2026-2027
            $table->string('semester', 16);             // 1st, 2nd, summer
            $table->date('starts_on')->nullable();
            $table->date('ends_on')->nullable();
            $table->boolean('is_current')->default(false)->index();
            $table->timestamps();
        });

        Schema::create('sections', function (Blueprint $table) {
            $table->id();
            $table->foreignId('term_id')->constrained()->cascadeOnDelete();
            $table->string('code', 32);
            $table->string('name')->nullable();
            $table->timestamps();
            $table->unique(['term_id', 'code']);
        });

        // Student membership in a section (needed for CSV section_code and enroll-by-section).
        Schema::create('section_students', function (Blueprint $table) {
            $table->id();
            $table->foreignId('section_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['section_id', 'user_id']);
        });

        Schema::create('courses', function (Blueprint $table) {
            $table->id();
            $table->string('code', 32);
            $table->string('title');
            $table->text('description')->nullable();
            $table->foreignId('term_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('teacher_id')->constrained('users');
            $table->boolean('is_archived')->default(false);
            $table->timestamps();
            $table->softDeletes();
            $table->index(['teacher_id', 'is_archived']);
        });

        Schema::create('course_teachers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['course_id', 'user_id']);
        });

        Schema::create('course_sections', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->foreignId('section_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['course_id', 'section_id']);
        });

        Schema::create('enrollments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('section_id')->nullable()->constrained()->nullOnDelete();
            $table->enum('status', ['active', 'dropped'])->default('active');
            $table->timestamps();
            $table->unique(['course_id', 'user_id']);
            $table->index(['user_id', 'status']);
        });

        Schema::create('import_batches', function (Blueprint $table) {
            $table->id();
            $table->string('type', 32);
            $table->foreignId('user_id')->constrained();
            $table->string('filename');
            $table->string('stored_path')->nullable();
            $table->enum('status', ['previewed', 'queued', 'processing', 'completed', 'failed'])->default('previewed');
            $table->unsignedInteger('total_rows')->default(0);
            $table->unsignedInteger('success_rows')->default(0);
            $table->unsignedInteger('error_rows')->default(0);
            $table->string('error_report_path')->nullable();
            $table->string('credentials_path')->nullable();
            $table->json('options')->nullable();
            $table->json('summary')->nullable();
            $table->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action', 64);
            $table->string('subject_type')->nullable();
            $table->unsignedBigInteger('subject_id')->nullable();
            $table->string('ip', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['action', 'created_at']);
            $table->index(['subject_type', 'subject_id']);
        });

        Schema::create('consent_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('document_type', 64);
            $table->string('version', 32);
            $table->timestamp('accepted_at');
            $table->string('ip', 45)->nullable();
            $table->timestamps();
            $table->index(['user_id', 'document_type']);
        });
    }

    public function down(): void
    {
        foreach (['consent_logs', 'audit_logs', 'import_batches', 'enrollments', 'course_sections',
            'course_teachers', 'courses', 'section_students', 'sections', 'terms'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
