<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\AssignmentRequest;
use App\Http\Requests\GradeSubmissionRequest;
use App\Http\Requests\SubmitAssignmentRequest;
use App\Http\Resources\AssignmentResource;
use App\Http\Resources\SubmissionResource;
use App\Models\Assignment;
use App\Models\Course;
use App\Models\Submission;
use App\Models\SubmissionFile;
use App\Models\User;
use App\Services\AssignmentService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AssignmentController extends Controller
{
    public function __construct(private AssignmentService $service) {}

    public function index(Request $request, Course $course)
    {
        $this->authorize('view', $course);
        $user = $request->user();
        $staff = $user->can('manage', $course);

        $q = $course->assignments()
            ->unless($staff, fn ($q) => $q->where('is_published', true)
                ->with(['mySubmission' => fn ($r) => $r->where('user_id', $user->id)]))
            ->when($staff, fn ($q) => $q->withCount([
                'submissions as submitted_count' => fn ($s) => $s->whereNotNull('submitted_at'),
                'submissions as graded_count' => fn ($s) => $s->whereNotNull('graded_at'),
            ]))
            ->orderByRaw('due_at is null')->orderBy('due_at')->orderByDesc('id');

        $list = $q->get()->each->setRelation('course', $course); // the per-item permission checks reuse it

        return AssignmentResource::collection($list)->additional(['server_now' => now()->toIso8601String()]);
    }

    public function store(AssignmentRequest $request, Course $course)
    {
        $a = $this->service->create($course, $request->user(), $request->validated());

        return (new AssignmentResource($a->refresh()))->response()->setStatusCode(201);
    }

    public function show(Request $request, Assignment $assignment)
    {
        $this->authorize('view', $assignment);
        if (! $request->user()->can('manage', $assignment)) {
            $assignment->load(['mySubmission' => fn ($r) => $r->where('user_id', $request->user()->id)->with('files')]);
        }

        return (new AssignmentResource($assignment))->additional(['server_now' => now()->toIso8601String()]);
    }

    public function update(AssignmentRequest $request, Assignment $assignment)
    {
        return new AssignmentResource($this->service->update($assignment, $request->validated()));
    }

    public function destroy(Assignment $assignment)
    {
        $this->authorize('manage', $assignment);
        $this->service->delete($assignment);

        return response()->noContent();
    }

    public function submit(SubmitAssignmentRequest $request, Assignment $assignment)
    {
        $sub = $this->service->submit($assignment, $request->user(), $request->file('files', []), $request->input('text'));

        return (new SubmissionResource($sub))->response()->setStatusCode(200);
    }

    /** Every active student, with their submission (or none) — the teacher's grading list. */
    public function submissions(Assignment $assignment)
    {
        $this->authorize('manage', $assignment);
        $subs = $assignment->submissions()->with('files')->get()->keyBy('user_id');
        $rows = $assignment->course->activeStudents()->orderBy('last_name')->orderBy('first_name')->get()
            ->map(fn (User $u) => [
                'student' => ['id' => $u->id, 'id_number' => $u->id_number, 'full_name' => $u->full_name],
                'submission' => ($s = $subs->get($u->id)) ? new SubmissionResource($s) : null,
            ]);

        return response()->json(['data' => $rows, 'assignment' => new AssignmentResource($assignment), 'server_now' => now()->toIso8601String()]);
    }

    public function grade(GradeSubmissionRequest $request, Assignment $assignment, User $student)
    {
        abort_unless($assignment->course->hasActiveStudent($student), 404, 'This student is not enrolled in the course.');
        $sub = $this->service->grade($assignment, $student, $request->user(), $request->validated());

        return (new SubmissionResource($sub->load('files')))->response()->setStatusCode(200);
    }

    public function downloadFile(Request $request, SubmissionFile $file): StreamedResponse
    {
        $sub = $file->submission;
        $user = $request->user();
        abort_unless($sub->user_id === $user->id || $user->can('manage', $sub->assignment), 403);
        abort_unless(Storage::disk($file->disk)->exists($file->path), 404, 'File is missing.');

        return Storage::disk($file->disk)->download($file->path, $file->original_name, [
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; sandbox",
        ]);
    }
}
