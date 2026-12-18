<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\ImportPreviewRequest;
use App\Http\Resources\ImportBatchResource;
use App\Jobs\ProcessStudentImport;
use App\Models\Course;
use App\Models\ImportBatch;
use App\Models\Term;
use App\Services\AuditLogger;
use App\Services\StudentCsvParser;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class StudentImportController extends Controller
{
    public function preview(ImportPreviewRequest $request, StudentCsvParser $parser): ImportBatchResource
    {
        if ($request->filled('course_id')) {
            $this->authorize('manage', Course::findOrFail($request->integer('course_id')));
        }
        $termId = $request->integer('term_id') ?: Term::current()?->id;
        if (! $termId) {
            throw ValidationException::withMessages(['term_id' => 'No current term is set. Choose a term or ask an administrator to set one.']);
        }

        $file = $request->file('file');
        $contents = $file->get();
        try {
            $parsed = $parser->parse($contents, $termId, $request->boolean('auto_create_sections'));
        } catch (\InvalidArgumentException $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }

        $batch = ImportBatch::create([
            'type' => 'students',
            'user_id' => $request->user()->id,
            'filename' => mb_substr($file->getClientOriginalName(), 0, 255),
            'status' => 'previewed',
            'total_rows' => $parsed['total'],
            'error_rows' => count($parsed['errors']),
            'options' => [
                'term_id' => $termId,
                'course_id' => $request->integer('course_id') ?: null,
                'auto_create_sections' => $request->boolean('auto_create_sections'),
            ],
            'summary' => [
                'rows' => $parsed['rows'],
                'errors' => $parsed['errors'],
                'new_sections' => $parsed['new_sections'],
            ],
        ]);
        $path = "imports/{$batch->id}/source.csv";
        Storage::disk(config('lms.imports.disk'))->put($path, $contents);
        $batch->update(['stored_path' => $path]);

        return new ImportBatchResource($batch);
    }

    public function confirm(ImportBatch $batch): ImportBatchResource
    {
        $this->authorize('confirm', $batch);
        abort_unless($batch->status === 'previewed', 409, 'This import has already been confirmed.');

        $batch->update(['status' => 'queued', 'summary' => null]);
        AuditLogger::log('import.confirmed', $batch, ['filename' => $batch->filename, 'rows' => $batch->total_rows]);
        ProcessStudentImport::dispatch($batch);

        return new ImportBatchResource($batch->fresh());
    }

    public function show(ImportBatch $batch): ImportBatchResource
    {
        $this->authorize('view', $batch);

        return new ImportBatchResource($batch);
    }

    public function errors(ImportBatch $batch): StreamedResponse
    {
        $this->authorize('view', $batch);
        abort_unless($batch->error_report_path, 404, 'No error report yet.');
        AuditLogger::log('export.import_errors', $batch);

        return Storage::disk(config('lms.imports.disk'))->download($batch->error_report_path, "import-{$batch->id}-errors.csv", ['Content-Type' => 'text/csv']);
    }

    /** Default passwords for newly created accounts. Downloadable once, then deleted. */
    public function credentials(ImportBatch $batch)
    {
        $this->authorize('view', $batch);
        $disk = Storage::disk(config('lms.imports.disk'));
        abort_unless($batch->credentials_path && $disk->exists($batch->credentials_path), 410, 'The credentials file was already downloaded.');

        $csv = Crypt::decryptString($disk->get($batch->credentials_path));
        $disk->delete($batch->credentials_path);
        $batch->update(['credentials_path' => null]);
        AuditLogger::log('export.import_credentials', $batch);

        return response($csv, 200, [
            'Content-Type' => 'text/csv',
            'Content-Disposition' => "attachment; filename=\"import-{$batch->id}-default-passwords.csv\"",
            'Cache-Control' => 'no-store',
        ]);
    }
}
