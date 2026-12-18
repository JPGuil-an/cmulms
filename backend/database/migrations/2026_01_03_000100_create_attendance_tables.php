<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attendance_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained()->cascadeOnDelete();
            $table->foreignId('created_by')->constrained('users');
            $table->foreignId('activity_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title');
            $table->dateTime('opens_at');
            $table->dateTime('closes_at');
            $table->timestamp('late_after')->nullable();
            $table->boolean('requires_code')->default(false);
            // Encrypted random secret; the 6-character code is derived from it (see AttendanceCode).
            $table->text('code_secret')->nullable();
            $table->unsignedSmallInteger('code_rotates_minutes')->nullable();
            $table->timestamp('finalized_at')->nullable(); // absentees recorded
            $table->timestamps();
            $table->softDeletes();
            $table->index(['course_id', 'opens_at']);
            $table->index(['finalized_at', 'closes_at']);
        });

        Schema::create('attendance_capture_tokens', function (Blueprint $table) {
            $table->id();
            $table->foreignId('attendance_session_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('token_hash', 64)->unique();
            $table->dateTime('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['attendance_session_id', 'user_id']);
        });

        Schema::create('attendance_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('attendance_session_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->enum('status', ['present', 'late', 'absent', 'excused']);
            $table->timestamp('submitted_at')->nullable(); // server clock; null when not self-submitted
            $table->string('photo_disk')->nullable();
            $table->string('photo_path')->nullable();
            $table->timestamp('photo_purged_at')->nullable();
            $table->string('ip', 45)->nullable();
            $table->string('user_agent', 1000)->nullable();
            $table->foreignId('override_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('override_reason', 500)->nullable();
            $table->timestamp('overridden_at')->nullable();
            $table->timestamps();
            $table->unique(['attendance_session_id', 'user_id']);
            $table->index(['photo_purged_at', 'photo_path']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_records');
        Schema::dropIfExists('attendance_capture_tokens');
        Schema::dropIfExists('attendance_sessions');
    }
};
