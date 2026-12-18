<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\QuestionPoolResource;
use App\Models\Course;
use App\Models\QuestionPool;
use App\Models\QuizPoolRule;
use App\Services\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class QuestionPoolController extends Controller
{
    public function index(Course $course)
    {
        $this->authorize('manage', $course);

        return QuestionPoolResource::collection($course->pools()->withCount('questions')->orderBy('name')->get());
    }

    public function store(Request $request, Course $course)
    {
        $this->authorize('manage', $course);
        $pool = $course->pools()->create([...$this->validated($request), 'created_by' => $request->user()->id]);
        AuditLogger::log('pool.created', $pool);

        return (new QuestionPoolResource($pool->loadCount('questions')))->response()->setStatusCode(201);
    }

    public function show(QuestionPool $pool)
    {
        $this->authorize('manage', $pool);
        $pool->loadCount('questions')->load(['questions' => fn ($q) => $q->with('options')->withExists('attemptQuestions as used')->orderBy('id')]);

        return new QuestionPoolResource($pool);
    }

    public function update(Request $request, QuestionPool $pool)
    {
        $this->authorize('manage', $pool);
        $pool->update($this->validated($request, partial: true));

        return new QuestionPoolResource($pool->loadCount('questions'));
    }

    public function destroy(QuestionPool $pool)
    {
        $this->authorize('manage', $pool);
        if (QuizPoolRule::where('pool_id', $pool->id)->whereHas('quiz')->exists()) {
            throw ValidationException::withMessages(['pool' => 'A quiz uses this pool. Remove it from the quiz first.']);
        }
        $pool->delete();
        AuditLogger::log('pool.deleted', $pool);

        return response()->noContent();
    }

    private function validated(Request $request, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'tags' => ['nullable', 'array', 'max:10'],
            'tags.*' => ['string', 'max:40'],
        ]);
    }
}
