<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\QuizRequest;
use App\Http\Resources\AttemptPresenter;
use App\Http\Resources\QuizResource;
use App\Models\AttemptEvent;
use App\Models\Course;
use App\Models\Quiz;
use App\Models\User;
use App\Services\AttemptService;
use App\Services\AuditLogger;
use App\Services\IntegrityReport;
use App\Services\ItemAnalysis;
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
                        'violation_count' => $a->violation_count,
                    ])->values(),
                ];
            })->values(),
            'server_now' => now()->toIso8601String(),
        ]);
    }

    public function itemAnalysis(Quiz $quiz)
    {
        $this->authorize('manage', $quiz);

        return response()->json(ItemAnalysis::forQuiz($quiz));
    }

    /**
     * Results and integrity summary, one row per attempt, in Philippine time. Cells that a
     * spreadsheet would treat as a formula are prefixed with an apostrophe. Audited.
     */
    public function export(Quiz $quiz)
    {
        $this->authorize('manage', $quiz);
        $attempts = $quiz->attempts()->with('user:id,id_number,full_name')->get()
            ->sortBy([fn ($a, $b) => strcmp($a->user->full_name, $b->user->full_name), ['attempt_no', 'asc']])->values();
        $events = AttemptEvent::whereIn('attempt_id', $attempts->pluck('id'))->get()->groupBy('attempt_id');
        $kept = $attempts->groupBy('user_id')->map(fn ($g) => AttemptService::keptScore($quiz, $g));
        $tz = config('lms.timezone');
        $fmt = fn ($d) => $d?->copy()->setTimezone($tz)->format('Y-m-d H:i:s') ?? '';

        $header = ['ID number', 'Name', 'Attempt', 'Status', 'Started (PHT)', 'Submitted (PHT)', 'Submission', 'Minutes taken',
            'Score', 'Max score', 'Kept score', 'Violations counted', 'Tab/window leaves', 'Seconds away', 'Full-screen exits',
            'Copy/cut/paste/right-click', 'PrintScreen/shortcuts', 'No face (times)', 'No face (seconds)', 'Several faces (times)',
            'Camera off (times)', 'Camera off (seconds)', 'Offline (times)', 'IP changes', 'Device changes', 'Start IP', 'Submit IP'];
        AuditLogger::log('quiz.exported', $quiz, ['attempts' => $attempts->count()]);

        return response()->streamDownload(function () use ($attempts, $events, $kept, $fmt, $header) {
            $h = fopen('php://output', 'w');
            fwrite($h, "\xEF\xBB\xBF"); // UTF-8 BOM so spreadsheet apps read names with ñ correctly
            fputcsv($h, $header, ',', '"', '');
            foreach ($attempts as $a) {
                $s = IntegrityReport::summary($a, $events->get($a->id, collect()));
                $row = [$a->user->id_number, $a->user->full_name, $a->attempt_no, $a->status, $fmt($a->started_at), $fmt($a->submitted_at),
                    $a->submit_type ?? '', $s['time_taken_seconds'] === null ? '' : round($s['time_taken_seconds'] / 60, 1),
                    $a->score ?? '', $a->max_score, $kept->get($a->user_id) ?? '', $s['violation_count'], $s['tab_leaves'], $s['away_seconds'],
                    $s['fullscreen_exits'], $s['copy'] + $s['cut'] + $s['paste'] + $s['contextmenu'], $s['printscreen'] + $s['shortcuts'],
                    $s['face_missing'], $s['face_missing_seconds'], $s['multiple_faces'], $s['camera_off'], $s['camera_off_seconds'],
                    $s['offline'], $s['ip_changes'], $s['device_changes'], $a->start_ip ?? '', $a->submit_ip ?? ''];
                fputcsv($h, array_map(fn ($v) => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'".$v : $v, $row), ',', '"', '');
            }
            fclose($h);
        }, 'quiz-'.$quiz->id.'-results.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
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
