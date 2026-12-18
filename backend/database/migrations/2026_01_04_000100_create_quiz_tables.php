<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Question bank, quizzes and attempts (SPEC §6 Assessment). Required time columns are
 * dateTime (not timestamp) so MariaDB/MySQL accept them without defaults; all values are UTC.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('question_pools', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->json('tags')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('pool_id')->constrained('question_pools')->cascadeOnDelete();
            $table->enum('type', ['single', 'true_false']);
            $table->text('body');
            $table->decimal('points', 6, 2)->default(1);
            $table->enum('difficulty', ['easy', 'medium', 'hard'])->nullable();
            $table->text('explanation')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['pool_id', 'deleted_at']);
        });

        Schema::create('question_options', function (Blueprint $table) {
            $table->id();
            $table->foreignId('question_id')->constrained()->cascadeOnDelete();
            $table->text('body');
            $table->boolean('is_correct')->default(false);
            $table->unsignedTinyInteger('position');
            $table->timestamps();
            $table->index(['question_id', 'position']);
        });

        Schema::create('quizzes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('activity_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title');
            $table->text('instructions')->nullable();
            $table->dateTime('opens_at')->nullable();
            $table->dateTime('closes_at')->nullable();
            $table->unsignedSmallInteger('time_limit_minutes')->nullable();
            $table->unsignedTinyInteger('max_attempts')->default(1);
            $table->enum('scoring_method', ['highest', 'last', 'average'])->default('highest');
            $table->boolean('shuffle_questions')->default(true);
            $table->boolean('shuffle_options')->default(true);
            $table->boolean('camera_required')->default(false);
            $table->boolean('fullscreen_required')->default(false);
            $table->boolean('desktop_only')->default(false);
            $table->enum('violation_policy', ['log_only', 'warn', 'auto_submit'])->default('log_only');
            $table->unsignedSmallInteger('violation_threshold')->nullable();
            $table->json('review_settings')->nullable();
            $table->string('disclosure_version', 40);
            $table->boolean('is_published')->default(false);
            $table->timestamp('published_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['course_id', 'is_published']);
        });

        Schema::create('quiz_pool_rules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quiz_id')->constrained()->cascadeOnDelete();
            $table->foreignId('pool_id')->constrained('question_pools')->cascadeOnDelete();
            $table->unsignedSmallInteger('pick_count');
            $table->decimal('points_override', 6, 2)->nullable();
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
            $table->unique(['quiz_id', 'pool_id']);
        });

        // Extra attempts granted to one student (teacher tool, audited).
        Schema::create('quiz_attempt_grants', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quiz_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('extra_attempts')->default(0);
            $table->timestamps();
            $table->unique(['quiz_id', 'user_id']);
        });

        Schema::create('attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quiz_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('attempt_no');
            $table->enum('status', ['in_progress', 'submitted', 'graded'])->default('in_progress');
            $table->dateTime('started_at');
            $table->dateTime('ends_at')->nullable(); // null = no time limit and no closing time
            $table->dateTime('submitted_at')->nullable();
            $table->enum('submit_type', ['manual', 'auto_timeout', 'auto_violation', 'teacher_forced'])->nullable();
            $table->decimal('score', 8, 2)->nullable();
            $table->decimal('max_score', 8, 2)->default(0);
            $table->string('disclosure_version', 40);
            $table->dateTime('disclosure_accepted_at');
            $table->dateTime('honesty_accepted_at')->nullable();
            $table->string('start_ip', 45)->nullable();
            $table->string('submit_ip', 45)->nullable();
            $table->string('start_user_agent', 1000)->nullable();
            $table->string('submit_user_agent', 1000)->nullable();
            $table->string('start_fingerprint', 128)->nullable();
            $table->string('submit_fingerprint', 128)->nullable();
            $table->unsignedInteger('extra_time_seconds')->default(0);
            $table->timestamps();
            // The unique key is the last line of defence for max_attempts (see AttemptService::start).
            $table->unique(['quiz_id', 'user_id', 'attempt_no']);
            $table->index(['quiz_id', 'user_id']);
            $table->index(['status', 'ends_at']);
        });

        Schema::create('attempt_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('attempt_id')->constrained()->cascadeOnDelete();
            $table->foreignId('question_id')->constrained();
            $table->unsignedSmallInteger('position');
            $table->json('option_order'); // option IDs in the order this student sees them
            $table->decimal('points', 6, 2);
            $table->unique(['attempt_id', 'question_id']);
            $table->index(['attempt_id', 'position']);
        });

        Schema::create('attempt_answers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('attempt_id')->constrained()->cascadeOnDelete();
            $table->foreignId('question_id')->constrained();
            $table->foreignId('option_id')->nullable()->constrained('question_options');
            $table->text('text')->nullable(); // for future short-answer and essay types
            $table->unsignedInteger('client_seq')->default(0);
            $table->unsignedSmallInteger('change_count')->default(0);
            $table->dateTime('answered_at')->nullable();
            $table->boolean('is_correct')->nullable();
            $table->decimal('points_awarded', 6, 2)->nullable();
            $table->timestamps();
            $table->unique(['attempt_id', 'question_id']);
        });

        Schema::create('attempt_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('attempt_id')->constrained()->cascadeOnDelete();
            $table->string('type', 30);
            $table->dateTime('occurred_at'); // server time of receipt
            $table->dateTime('client_at')->nullable(); // reported by the browser, for ordering only
            $table->unsignedInteger('duration_ms')->nullable();
            $table->json('meta')->nullable();
            $table->string('client_id', 64)->nullable(); // makes batched re-sends idempotent
            $table->timestamp('created_at')->nullable();
            $table->unique(['attempt_id', 'client_id']);
            $table->index(['attempt_id', 'occurred_at']);
        });
    }

    public function down(): void
    {
        foreach (['attempt_events', 'attempt_answers', 'attempt_questions', 'attempts', 'quiz_attempt_grants',
            'quiz_pool_rules', 'quizzes', 'question_options', 'questions', 'question_pools'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
