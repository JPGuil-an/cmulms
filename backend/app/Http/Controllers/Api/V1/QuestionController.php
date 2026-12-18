<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\QuestionRequest;
use App\Http\Resources\QuestionResource;
use App\Models\Question;
use App\Models\QuestionPool;
use App\Services\QuestionBank;
use Illuminate\Http\Request;

class QuestionController extends Controller
{
    public function __construct(private QuestionBank $bank) {}

    public function store(QuestionRequest $request, QuestionPool $pool)
    {
        $q = $this->bank->create($pool, $request->validated());

        return (new QuestionResource($q))->response()->setStatusCode(201);
    }

    public function update(QuestionRequest $request, Question $question)
    {
        return new QuestionResource($this->bank->update($question, $request->validated()));
    }

    /** Copy a question (e.g. to edit one that students have already answered). */
    public function duplicate(Question $question)
    {
        $this->authorize('manage', $question);
        $question->load('options');
        $copy = $this->bank->create($question->pool, [
            ...$question->only(['type', 'body', 'points', 'difficulty', 'explanation']),
            'options' => $question->options->map->only(['body', 'is_correct'])->all(),
        ]);

        return (new QuestionResource($copy))->response()->setStatusCode(201);
    }

    /** Soft delete: past attempts keep showing the question. */
    public function destroy(Question $question)
    {
        $this->authorize('manage', $question);
        $question->delete();

        return response()->noContent();
    }

    /** Preview an Aiken file: parsed questions plus line-numbered errors. Saves nothing. */
    public function aikenPreview(Request $request, QuestionPool $pool)
    {
        $this->authorize('manage', $pool);
        $parsed = $this->bank->parser()->parse($this->aikenText($request));

        return response()->json([
            'questions' => $parsed['questions'],
            'errors' => $parsed['errors'],
            'can_import' => ! $parsed['errors'],
        ]);
    }

    /** Import; the server parses again and saves nothing if there is any error. */
    public function aikenConfirm(Request $request, QuestionPool $pool)
    {
        $this->authorize('manage', $pool);
        $points = (float) ($request->validate(['points' => ['nullable', 'numeric', 'min:0.01', 'max:100']])['points'] ?? 1);
        $text = $this->aikenText($request);
        $parsed = $this->bank->parser()->parse($text);
        if ($parsed['errors']) {
            return response()->json(['message' => 'The file has errors. Nothing was imported.', 'errors' => ['file' => ['The file has errors.']],
                'lines' => $parsed['errors']], 422);
        }

        return response()->json($this->bank->importAiken($pool, $text, $points), 201);
    }

    private function aikenText(Request $request): string
    {
        $request->validate([
            'file' => ['required_without:text', 'file', 'mimes:txt', 'max:'.config('lms.exam.aiken_max_kb')],
            'text' => ['required_without:file', 'string', 'max:'.(config('lms.exam.aiken_max_kb') * 1024)],
        ]);

        return $request->hasFile('file') ? (string) file_get_contents($request->file('file')->getRealPath()) : (string) $request->input('text');
    }
}
