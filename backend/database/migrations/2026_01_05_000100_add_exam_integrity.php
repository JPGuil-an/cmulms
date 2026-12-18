<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('attempts', function (Blueprint $table) {
            // Server-counted episodes of leaving the exam (tab hidden, window blur, full-screen exit).
            $table->unsignedSmallInteger('violation_count')->default(0)->after('extra_time_seconds');
            // Violations before this time are not counted again (set when a teacher reopens).
            $table->dateTime('violations_since')->nullable()->after('violation_count');
            // Last IP / fingerprint seen during the attempt, to flag changes mid-attempt.
            $table->string('last_ip', 45)->nullable()->after('submit_ip');
            $table->string('last_fingerprint', 128)->nullable()->after('submit_fingerprint');
        });

        // Every applied autosave, for the answer-change timeline in the integrity report.
        Schema::create('attempt_answer_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('attempt_id')->constrained()->cascadeOnDelete();
            $table->foreignId('question_id')->constrained()->cascadeOnDelete();
            $table->foreignId('option_id')->nullable()->constrained('question_options')->nullOnDelete();
            $table->unsignedInteger('client_seq');
            $table->dateTime('saved_at');
            $table->index(['attempt_id', 'saved_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attempt_answer_changes');
        Schema::table('attempts', function (Blueprint $table) {
            $table->dropColumn(['violation_count', 'violations_since', 'last_ip', 'last_fingerprint']);
        });
    }
};
