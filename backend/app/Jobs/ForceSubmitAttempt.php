<?php

namespace App\Jobs;

use App\Models\Attempt;
use App\Services\AttemptService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Dispatched with a delay of ends_at + grace when an attempt starts (and again after extra time
 * or a reopen). If ends_at has since moved, the attempt is not overdue yet and this run does
 * nothing; the newer job (or the every-minute sweep) will handle it.
 */
class ForceSubmitAttempt implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public array $backoff = [5, 15, 60];

    public function __construct(public int $attemptId) {}

    public function handle(AttemptService $attempts): void
    {
        $attempt = Attempt::with('quiz')->find($this->attemptId);
        if ($attempt && $attempt->isOverdue()) {
            $attempts->finalize($attempt, 'auto_timeout');
        }
    }
}
