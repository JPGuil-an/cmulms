<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\AttemptPresenter;
use App\Models\Attempt;
use App\Services\AttemptService;
use App\Services\IntegrityReport;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AttemptController extends Controller
{
    public function __construct(private AttemptService $attempts) {}

    /** Teacher: integrity flags for review, with the event timeline and answer changes. */
    public function report(Attempt $attempt)
    {
        $this->authorize('manage', $attempt);

        return response()->json(IntegrityReport::build($attempt));
    }

    /** State, questions in the persisted order, saved answers, ends_at and server_now. */
    public function show(Request $request, Attempt $attempt)
    {
        $this->authorize('view', $attempt);
        if ($attempt->isOverdue()) {
            $attempt = $this->attempts->finalize($attempt, 'auto_timeout');
        }

        return response()->json($attempt->user_id === $request->user()->id
            ? AttemptPresenter::forStudent($attempt)
            : AttemptPresenter::forStaff($attempt));
    }

    public function answer(Request $request, Attempt $attempt, int $question)
    {
        $this->authorize('work', $attempt);
        $data = $request->validate([
            'option_id' => ['present', 'nullable', 'integer'],
            'client_seq' => ['required', 'integer', 'min:1', 'max:4294967295'],
        ]);
        if ($attempt->isInProgress()) {
            IntegrityReport::trackDevice($attempt, $request);
        }
        $result = $this->attempts->saveAnswer($attempt, $question, $data['option_id'], (int) $data['client_seq']);

        return response()->json([
            ...$result,
            'ends_at' => $attempt->ends_at?->toIso8601String(),
            'remaining_seconds' => $attempt->remainingSeconds(),
            'server_now' => now()->toIso8601String(),
        ]);
    }

    public function events(Request $request, Attempt $attempt)
    {
        $this->authorize('work', $attempt);
        $data = $request->validate([
            'events' => ['required', 'array', 'min:1', 'max:'.config('lms.exam.max_events_per_batch')],
            'events.*.id' => ['required', 'string', 'max:64'],
            'events.*.type' => ['required', Rule::in(array_diff(Attempt::EVENT_TYPES, Attempt::SERVER_EVENT_TYPES))],
            'events.*.client_at' => ['nullable', 'date'],
            'events.*.duration_ms' => ['nullable', 'integer', 'min:0', 'max:86400000'],
            'events.*.meta' => ['nullable', 'array', 'max:10'],
        ]);

        IntegrityReport::trackDevice($attempt, $request);

        return response()->json([...$this->attempts->recordEvents($attempt->load('quiz'), $data['events']), 'server_now' => now()->toIso8601String()]);
    }

    public function submit(Request $request, Attempt $attempt)
    {
        $this->authorize('work', $attempt);
        $data = $request->validate([
            'honesty_accepted' => ['required', 'accepted'],
            'fingerprint' => ['nullable', 'string', 'max:128'],
        ], ['honesty_accepted.*' => 'Tick the honesty statement before submitting.']);

        return response()->json(AttemptPresenter::forStudent($this->attempts->submit($attempt, $data, $request)));
    }

    public function extraTime(Request $request, Attempt $attempt)
    {
        $this->authorize('manage', $attempt);
        $data = $request->validate(['minutes' => ['required', 'integer', 'min:1', 'max:240'], 'reason' => ['required', 'string', 'min:3', 'max:500']]);

        return response()->json(AttemptPresenter::forStaff($this->attempts->grantExtraTime($attempt, $data['minutes'], $data['reason'])));
    }

    public function reopen(Request $request, Attempt $attempt)
    {
        $this->authorize('manage', $attempt);
        $data = $request->validate(['minutes' => ['required', 'integer', 'min:1', 'max:240'], 'reason' => ['required', 'string', 'min:3', 'max:500']]);

        return response()->json(AttemptPresenter::forStaff($this->attempts->reopen($attempt, $data['minutes'], $data['reason'])));
    }

    public function forceSubmit(Request $request, Attempt $attempt)
    {
        $this->authorize('manage', $attempt);
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:500']]);

        return response()->json(AttemptPresenter::forStaff($this->attempts->forceSubmit($attempt, $data['reason'])));
    }
}
