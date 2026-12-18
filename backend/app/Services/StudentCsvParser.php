<?php

namespace App\Services;

use App\Enums\Role;
use App\Models\Section;
use App\Models\User;

/**
 * Parses and validates a student CSV (full_name, id_number, section_code).
 * Pure validation: writes nothing to the database.
 */
class StudentCsvParser
{
    public const REQUIRED = ['full_name', 'id_number', 'section_code'];

    /**
     * @return array{total:int, rows:list<array>, errors:list<array>, new_sections:list<string>}
     */
    public function parse(string $contents, int $termId, bool $autoCreateSections): array
    {
        $contents = preg_replace('/^\xEF\xBB\xBF/', '', $contents) ?? '';   // UTF-8 BOM
        $contents = str_replace(["\r\n", "\r"], "\n", $contents);
        if (! mb_check_encoding($contents, 'UTF-8')) {
            $contents = mb_convert_encoding($contents, 'UTF-8', 'Windows-1252');
        }

        $lines = explode("\n", $contents);
        $rows = [];
        $errors = [];
        $header = null;
        $seen = [];
        $total = 0;
        $maxRows = config('lms.imports.max_rows');

        $existingSections = Section::where('term_id', $termId)->pluck('code')
            ->mapWithKeys(fn ($c) => [mb_strtoupper($c) => $c])->all();
        $newSections = [];

        foreach ($lines as $i => $line) {
            $lineNo = $i + 1;
            if (trim($line) === '') {
                continue;
            }
            $cells = array_map(fn ($c) => trim((string) $c), str_getcsv($line, ',', '"', ''));

            if ($header === null) {
                $header = array_map(fn ($h) => mb_strtolower(str_replace(' ', '_', $h)), $cells);
                $missing = array_diff(self::REQUIRED, $header);
                if ($missing) {
                    throw new \InvalidArgumentException('Missing required column(s): '.implode(', ', $missing).'. Expected header: full_name,id_number,section_code');
                }

                continue;
            }

            $total++;
            if ($total > $maxRows) {
                throw new \InvalidArgumentException("The file has more than {$maxRows} rows. Split it into smaller files.");
            }

            if (count($cells) !== count($header)) {
                $errors[] = $this->error($lineNo, $line, '', 'Malformed row: expected '.count($header).' columns, found '.count($cells).'.');

                continue;
            }
            $r = array_combine($header, $cells);
            $idNumber = $r['id_number'];
            $sectionCode = mb_strtoupper($r['section_code']);

            $blank = array_filter(self::REQUIRED, fn ($k) => $r[$k] === '');
            if ($blank) {
                $errors[] = $this->error($lineNo, $line, $idNumber, 'Blank field(s): '.implode(', ', $blank).'.');

                continue;
            }
            if (! preg_match('/^[A-Za-z0-9-]{3,32}$/', $idNumber)) {
                $errors[] = $this->error($lineNo, $line, $idNumber, 'ID number must be 3-32 letters, digits or dashes.');

                continue;
            }
            $idKey = mb_strtolower($idNumber);
            if (isset($seen[$idKey])) {
                $errors[] = $this->error($lineNo, $line, $idNumber, "Duplicate ID number in file (first seen on line {$seen[$idKey]}).");

                continue;
            }
            $seen[$idKey] = $lineNo;

            if (! isset($existingSections[$sectionCode])) {
                if (! $autoCreateSections) {
                    $errors[] = $this->error($lineNo, $line, $idNumber, "Unknown section code \"{$r['section_code']}\" in the selected term.");

                    continue;
                }
                $newSections[$sectionCode] = true;
            }

            try {
                $name = NameParser::parse($r['full_name']);
            } catch (\InvalidArgumentException $e) {
                $errors[] = $this->error($lineNo, $line, $idNumber, $e->getMessage());

                continue;
            }

            $rows[] = [
                'line' => $lineNo,
                'id_number' => $idNumber,
                'section_code' => $existingSections[$sectionCode] ?? $sectionCode,
                ...$name,
            ];
        }

        if ($header === null) {
            throw new \InvalidArgumentException('The file is empty.');
        }

        // Existing accounts: mark update vs create, reject IDs owned by non-students.
        $existing = User::withTrashed()->whereIn('id_number', array_column($rows, 'id_number'))
            ->get(['id', 'id_number', 'role'])->keyBy(fn ($u) => mb_strtolower($u->id_number));
        $valid = [];
        foreach ($rows as $row) {
            $u = $existing[mb_strtolower($row['id_number'])] ?? null;
            if ($u && $u->role !== Role::Student) {
                $errors[] = $this->error($row['line'], '', $row['id_number'], 'This ID number belongs to a non-student account.');

                continue;
            }
            $row['action'] = $u ? 'update' : 'create';
            $valid[] = $row;
        }

        usort($errors, fn ($a, $b) => $a['line'] <=> $b['line']);

        return [
            'total' => $total,
            'rows' => $valid,
            'errors' => $errors,
            'new_sections' => array_keys($newSections),
        ];
    }

    private function error(int $line, string $raw, string $idNumber, string $message): array
    {
        return ['line' => $line, 'id_number' => $idNumber, 'raw' => mb_substr($raw, 0, 300), 'message' => $message];
    }
}
