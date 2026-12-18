<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\QuizRequest;
use App\Http\Resources\AttemptPresenter;
use App\Http\Resources\QuizResource;
use App\Models\Course;
use App\Models\Quiz;
use App\Models\User;
use App\Services\AttemptService;
use App\Services\QuizService;
use Illuminate\Http\Request;

class QuizController extends Controller
{
    public function __construct(private QuizService $quizzes, private AttemptService $attempts) {}

    public function index(Request $request, Course $course)
    {
        $this->authorize('view', $course);
        $q = $course->quizzes()->with('rules.pool')
            ->unless($request->user()->can('manage', $course), fn ($q) => $q->where('is_published', true))
            ->orderByRaw('closes_at is null')->orderBy('closes_at')->orderByDesc('id');

        return QuizResource::collection($q->get())->additional(['server_now' => now()->toIso8601String()]);
    }

    public function store(QuizRequest $request, Course $course)
    {
        $quiz = $this->quizzes->create($course, $request->user(), $request->validated());

        return (new QuizResource($quiz->load('rules.pool')))->response()->setStatusCode(201);
    }

    public function show(Quiz $quiz)
    {
        $this->authorize('view', $quiz);

        return (new QuizResource($quiz->load('rules.pool')))->additional(['server_now' => now()->toIso8601String()]);
    }

    public function update(QuizRequest $request, Quiz $quiz)
    {
        $quiz = $this->quizzes->update($quiz, $request->validated());

        return new QuizResource($quiz->load('rules.pool'));
    }

    public function destroy(Quiz $quiz)
    {
        $this->authorize('manage', $quiz);
        $this->quizzes->delete($quiz);

        return response()->noContent();
    }

    public function rules(Request $request, Quiz $quiz)
    {
        $this->authorize('manage', $quiz);
        $data = $request->validate([
            'rules' => ['present', 'array', 'max:20'],
            'rules.*.pool_id' => ['required', 'integer'],
            'rules.*.pick_count' => ['required', 'integer', 'min:1', 'max:200'],
            'rules.*.points_override' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ]);
        $this->quizzes->setRules($quiz, $data['rules']);

        return new QuizResource($quiz->refresh()->load('rules.pool'));
    }

    public function disclosure(Quiz $quiz)
    {
        $this->authorize('view', $quiz);

        return response()->json([
            ...config('disclosure'),
            'version' => $quiz->disclosure_version,
            'quiz' => ['camera_required' => $quiz->camera_required, 'fullscreen_required' => $quiz->fullscreen_required,
                'desktop_only' => $quiz->desktop_only, 'violation_policy' => $quiz->violation_policy,
                'violation_threshold' => $quiz->violation_threshold],
        ]);
    }

    /** Start a new attempt, or resume the one in progress (200). Requires the disclosure to be accepted. */
    public function start(Request $request, Quiz $quiz)
    {
        $this->authorize('take', $quiz);
        $data = $request->validate([
            'disclosure_accepted' => ['required', 'accepted'],
            'disclosure_version' => ['required', 'string', 'max:40'],
            'fingerprint' => ['nullable', 'string', 'max:128'],
        ]);
        [$attempt, $resumed] = $this->attempts->startOrResume($quiz, $request->user(), $data, $request);

        return response()->json([...AttemptPresenter::forStudent($attempt->load('quiz')), 'resumed' => $resumed], $resumed ? 200 : 201);
    }

    /** Teacher: every attempt, plus students who have not started. */
    public function attempts(Quiz $quiz)
    {
        $this->authorize('manage', $quiz);
        $attempts = $quiz->attempts()->with('user:id,id_number,full_name')->orderBy('user_id')->orderBy('attempt_no')->get()->groupBy('user_id');
        $students = $quiz->course->activeStudents()->orWhereIn('id', $attempts->keys())
            ->orderBy('last_name')->orderBy('first_name')->get(['id', 'id_number', 'full_name']);

        return response()->json([
            'data' => $students->map(function (User $u) use ($attempts, $quiz) {
                $mine = $attempts->get($u->id, collect());

                return [
                    'student' => ['id' => $u->id, 'id_number' => $u->id_number, 'full_name' => $u->full_name],
                    'attempts_allowed' => $quiz->attemptsAllowedFor($u),
                    'kept_score' => AttemptService::keptScore($quiz, $mine),
                    'attempts' => $mine->map(fn ($a) => [
                        'id' => $a->id, 'attempt_no' => $a->attempt_no, 'status' => $a->status,
                        'started_at' => $a->started_at->toIso8601String(), 'ends_at' => $a->ends_at?->toIso8601String(),
                        'submitted_at' => $a->submitted_at?->toIso8601String(), 'submit_type' => $a->submit_type,
                        'score' => $a->score, 'max_score' => $a->max_score, 'extra_time_seconds' => $a->extra_time_seconds,
                    ])->values(),
                ];
            })->values(),
            'server_now' => now()->toIso8601String(),
        ]);
    }

    public function extraAttempt(Request $request, Quiz $quiz)
    {
        $this->authorize('manage', $quiz);
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'count' => ['sometimes', 'integer', 'min:1', 'max:5'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);
        $student = User::findOrFail($data['user_id']);
        abort_unless($quiz->course->hasActiveStudent($student), 422, 'That student is not enrolled in this course.');

        return response()->json(['attempts_allowed' => $this->attempts->grantExtraAttempt($quiz, $student, $data['count'] ?? 1, $data['reason'])]);
    }
}
