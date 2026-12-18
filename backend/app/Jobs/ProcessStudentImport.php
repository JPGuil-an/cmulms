<?php

namespace App\Jobs;

use App\Models\ImportBatch;
use App\Services\StudentImporter;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class ProcessStudentImport implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public array $backoff = [10, 60];

    public int $timeout = 600;

    public function __construct(public ImportBatch $batch) {}

    public function handle(StudentImporter $importer): void
    {
        $importer->run($this->batch);
    }

    public function failed(\Throwable $e): void
    {
        $this->batch->update(['status' => 'failed', 'summary' => ['message' => 'Import failed. Please try again or contact the administrator.']]);
    }
}
