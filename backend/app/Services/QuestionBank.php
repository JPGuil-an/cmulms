<?php

namespace App\Services;

use App\Models\Question;
use App\Models\QuestionPool;
use App\Services\Aiken\AikenParser;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class QuestionBank
{
    public function create(QuestionPool $pool, array $data): Question
    {
        return DB::transaction(function () use ($pool, $data) {
            $q = $pool->questions()->create($this->fields($data));
            $this->replaceOptions($q, $data['options']);

            return $q->load('options');
        });
    }

    public function update(Question $q, array $data): Question
    {
        if ($q->isUsed()) {
            throw ValidationException::withMessages(['question' => 'Students have already answered this question, so it cannot be changed (past grades would change). Duplicate it and edit the copy.']);
        }

        return DB::transaction(function () use ($q, $data) {
            $q->update($this->fields($data));
            if (array_key_exists('options', $data)) {
                $this->replaceOptions($q, $data['options']);
            }

            return $q->load('options');
        });
    }

    /**
     * Import an Aiken file into a pool. Re-parses on the server and saves nothing unless the
     * whole file is valid (the preview is only a convenience).
     *
     * @return array{imported: int}
     */
    public function importAiken(QuestionPool $pool, string $text, float $points = 1): array
    {
        $parsed = $this->parser()->parse($text);
        if ($parsed['errors']) {
            throw ValidationException::withMessages(['file' => 'The file has errors. Nothing was imported.'])
                ->status(422);
        }

        DB::transaction(function () use ($pool, $parsed, $points) {
            foreach ($parsed['questions'] as $item) {
                $q = $pool->questions()->create(['type' => $item['type'], 'body' => $item['body'], 'points' => $points]);
                $this->replaceOptions($q, $item['options']);
            }
        });

        AuditLogger::log('questions.aiken_imported', $pool, ['count' => count($parsed['questions'])]);

        return ['imported' => count($parsed['questions'])];
    }

    public function parser(): AikenParser
    {
        return new AikenParser(config('lms.exam.aiken_max_questions'));
    }

    private function fields(array $data): array
    {
        return array_intersect_key($data, array_flip(['type', 'body', 'points', 'difficulty', 'explanation']));
    }

    private function replaceOptions(Question $q, array $options): void
    {
        $q->options()->delete();
        foreach (array_values($options) as $i => $o) {
            $q->options()->create(['body' => $o['body'], 'is_correct' => (bool) $o['is_correct'], 'position' => $i]);
        }
    }
}
