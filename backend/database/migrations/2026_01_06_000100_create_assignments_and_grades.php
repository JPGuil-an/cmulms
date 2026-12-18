<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('grade_categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->string('name', 100);
            $table->decimal('weight', 5, 2); // percent of the course grade
            // Attendance rate (present or late = attended, excused not counted) is this category's score.
            $table->boolean('includes_attendance')->default(false);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
            $table->unique(['course_id', 'name']);
        });

        Schema::create('assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('grade_category_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 200);
            $table->text('instructions')->nullable();
            $table->dateTime('due_at')->nullable();
            // {accept_late: bool, penalty_per_day: 0-100, max_late_days: int|null}
            $table->json('late_policy')->nullable();
            $table->decimal('max_points', 6, 2);
            $table->boolean('allow_resubmit')->default(true);
            $table->unsignedTinyInteger('max_files')->default(5);
            $table->boolean('is_published')->default(false);
            $table->dateTime('published_at')->nullable();
            $table->foreignId('activity_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['course_id', 'due_at']);
        });

        Schema::create('submissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('assignment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->dateTime('submitted_at')->nullable(); // null: graded without an online submission
            $table->boolean('is_late')->default(false);
            $table->unsignedSmallInteger('late_days')->default(0);
            $table->decimal('penalty_percent', 5, 2)->default(0);
            $table->text('text')->nullable();
            $table->unsignedSmallInteger('version')->default(0);
            $table->decimal('score', 6, 2)->nullable(); // the teacher's mark before any late penalty
            $table->decimal('final_score', 6, 2)->nullable(); // after the penalty; this is what counts
            $table->text('feedback')->nullable();
            $table->dateTime('graded_at')->nullable();
            $table->foreignId('graded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['assignment_id', 'user_id']);
        });

        Schema::create('submission_files', function (Blueprint $table) {
            $table->id();
            $table->foreignId('submission_id')->constrained()->cascadeOnDelete();
            $table->string('disk', 32);
            $table->string('path');
            $table->string('original_name');
            $table->string('mime', 150)->nullable();
            $table->unsignedBigInteger('size');
            $table->timestamps();
        });

        Schema::table('quizzes', function (Blueprint $table) {
            $table->foreignId('grade_category_id')->nullable()->after('course_id')->constrained()->nullOnDelete();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->string('privacy_ack_version', 32)->nullable();
            $table->dateTime('privacy_ack_at')->nullable();
        });

        Schema::table('attempts', function (Blueprint $table) {
            $table->dateTime('integrity_purged_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('attempts', fn (Blueprint $t) => $t->dropColumn('integrity_purged_at'));
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['privacy_ack_version', 'privacy_ack_at']));
        Schema::table('quizzes', function (Blueprint $t) {
            $t->dropConstrainedForeignId('grade_category_id');
        });
        foreach (['submission_files', 'submissions', 'assignments', 'grade_categories'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
