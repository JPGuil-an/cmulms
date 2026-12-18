<?php

namespace App\Services;

use App\Enums\Role;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\ImportBatch;
use App\Models\Section;
use App\Models\User;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;

/**
 * Applies a previewed student import. Idempotent: users are matched on id_number,
 * so re-running the same file updates instead of duplicating.
 */
class StudentImporter
{
    public function run(ImportBatch $batch): void
    {
        $disk = Storage::disk(config('lms.imports.disk'));
        $batch->update(['status' => 'processing']);

        $opts = $batch->options ?? [];
        $termId = (int) $opts['term_id'];
        $course = isset($opts['course_id']) ? Course::find($opts['course_id']) : null;

        // Re-parse the stored file so the DB state at run time is what counts.
        $parsed = app(StudentCsvParser::class)->parse(
            $disk->get($batch->stored_path), $termId, (bool) ($opts['auto_create_sections'] ?? false)
        );

        $errors = $parsed['errors'];
        $credentials = [];
        $created = 0;
        $updated = 0;
        $sections = Section::where('term_id', $termId)->get()->keyBy(fn ($s) => mb_strtoupper($s->code));

        foreach (array_chunk($parsed['rows'], 200) as $chunk) {
            DB::transaction(function () use ($chunk, $termId, $course, &$sections, &$credentials, &$created, &$updated, &$errors) {
                foreach ($chunk as $row) {
                    try {
                        $key = mb_strtoupper($row['section_code']);
                        $section = $sections[$key] ??= Section::firstOrCreate(
                            ['term_id' => $termId, 'code' => $row['section_code']], ['name' => $row['section_code']]
                        );

                        $user = User::withTrashed()->where('id_number', $row['id_number'])->first();
                        if ($user) {
                            $user->fill([
                                'first_name' => $row['first_name'],
                                'last_name' => $row['last_name'],
                                'full_name' => $row['full_name'],
                            ]);
                            if ($user->trashed()) {
                                $user->restore();
                            }
                            $user->save();
                            $updated++;
                        } else {
                            $password = DefaultPassword::for($row['id_number']);
                            $user = User::create([
                                'id_number' => $row['id_number'],
                                'first_name' => $row['first_name'],
                                'last_name' => $row['last_name'],
                                'full_name' => $row['full_name'],
                                'password' => Hash::make($password),
                                'role' => Role::Student,
                                'must_change_password' => true,
                            ]);
                            $credentials[] = [$row['id_number'], $row['full_name'], $section->code, $password];
                            $created++;
                        }

                        $user->sections()->syncWithoutDetaching([$section->id]);

                        if ($course) {
                            $course->sections()->syncWithoutDetaching([$section->id]);
                            Enrollment::updateOrCreate(
                                ['course_id' => $course->id, 'user_id' => $user->id],
                                ['section_id' => $section->id, 'status' => 'active']
                            );
                        }
                    } catch (\Throwable $e) {
                        report($e);
                        $errors[] = ['line' => $row['line'], 'id_number' => $row['id_number'], 'raw' => '', 'message' => 'Could not save row.'];
                    }
                }
            });
        }

        $dir = "imports/{$batch->id}";
        $errorPath = "{$dir}/errors.csv";
        $disk->put($errorPath, $this->csv(['line', 'id_number', 'error', 'raw'],
            array_map(fn ($e) => [$e['line'], $e['id_number'], $e['message'], $e['raw']], $errors)));

        $credPath = null;
        if ($credentials) {
            $credPath = "{$dir}/credentials.enc";
            $disk->put($credPath, Crypt::encryptString(
                $this->csv(['id_number', 'full_name', 'section_code', 'default_password'], $credentials)
            ));
        }

        $batch->update([
            'status' => 'completed',
            'total_rows' => $parsed['total'],
            'success_rows' => $created + $updated,
            'error_rows' => count($errors),
            'error_report_path' => $errorPath,
            'credentials_path' => $credPath,
            'summary' => [
                'created' => $created,
                'updated' => $updated,
                'errors' => array_slice($errors, 0, 200),
                'new_sections' => $parsed['new_sections'],
            ],
        ]);

        AuditLogger::log('import.completed', $batch, [
            'created' => $created, 'updated' => $updated, 'errors' => count($errors),
        ], $batch->user);
    }

    public static function csv(array $header, array $rows): string
    {
        $h = fopen('php://temp', 'r+');
        fputcsv($h, $header, ',', '"', '');
        foreach ($rows as $r) {
            // Neutralise spreadsheet formula injection.
            fputcsv($h, array_map(fn ($v) => is_string($v) && preg_match('/^[=+\-@]/', $v) ? "'".$v : $v, $r), ',', '"', '');
        }
        rewind($h);
        $out = stream_get_contents($h);
        fclose($h);

        return $out;
    }
}
