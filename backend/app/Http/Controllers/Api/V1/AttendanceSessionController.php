<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\AttendanceSessionRequest;
use App\Http\Resources\AttendanceRecordResource;
use App\Http\Resources\AttendanceSessionResource;
use App\Models\AttendanceSession;
use App\Models\Course;
use App\Models\User;
use App\Services\AttendanceService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class AttendanceSessionController extends Controller
{
    public function __construct(private AttendanceService $attendance) {}

    public function index(Request $request, Course $course): AnonymousResourceCollection
    {
        $this->authorize('view', $course);
        $q = $course->attendanceSessions()->orderByDesc('opens_at')->orderByDesc('id')->limit(200);
        $this->withExtras($q, $request->user(), $course);

        return AttendanceSessionResource::collection($q->get())->additional(['server_now' => now()->toIso8601String()]);
    }

    public function store(AttendanceSessionRequest $request, Course $course): JsonResponse
    {
        $session = $this->attendance->create($course, $request->user(), $request->validated());

        return $this->show($request, $session)->response()->setStatusCode(201);
    }

    public function show(Request $request, AttendanceSession $session): AttendanceSessionResource
    {
        $this->authorize('view', $session);
        $fresh = $this->withExtras(AttendanceSession::whereKey($session->id), $request->user(), $session->course)->firstOrFail();

        return (new AttendanceSessionResource($fresh))->additional(['server_now' => now()->toIso8601String()]);
    }

    public function update(AttendanceSessionRequest $request, AttendanceSession $session): AttendanceSessionResource
    {
        $this->attendance->update($session, $request->validated());

        return $this->show($request, $session);
    }

    public function destroy(AttendanceSession $session)
    {
        $this->authorize('manage', $session);
        $this->attendance->delete($session);

        return response()->noContent();
    }

    public function regenerateCode(Request $request, AttendanceSession $session): AttendanceSessionResource
    {
        $this->authorize('manage', $session);
        $this->attendance->regenerateCode($session);

        return $this->show($request, $session);
    }

    /** Step 1 of check-in: server-side code check; returns a short-lived single-use capture token. */
    public function verifyCode(Request $request, AttendanceSession $session): JsonResponse
    {
        $this->authorize('checkIn', $session);
        $data = $request->validate(['code' => ['nullable', 'string', 'max:20']]);

        return response()->json([
            ...$this->attendance->issueToken($session, $request->user(), $data['code'] ?? null),
            'server_now' => now()->toIso8601String(),
        ]);
    }

    /** Step 2: the live photo (canvas capture) plus the token. Time, IP and user agent come from the server. */
    public function submit(Request $request, AttendanceSession $session): JsonResponse
    {
        $this->authorize('checkIn', $session);
        $data = $request->validate([
            'token' => ['required', 'string', 'max:100'],
            'photo' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:'.config('lms.attendance.photo_max_kb')],
        ]);

        $record = $this->attendance->submit($session, $request->user(), $data['token'], $data['photo'], $request);

        return (new AttendanceRecordResource($record))->response()->setStatusCode(201);
    }

    /** Teacher roster: every active student, with their record if any. */
    public function records(AttendanceSession $session): JsonResponse
    {
        $this->authorize('manage', $session);
        $records = $session->records()->with('overrider:id,full_name')->get()->keyBy('user_id');
        $students = $session->course->activeStudents()
            ->orWhereIn('id', $records->keys())
            ->orderBy('last_name')->orderBy('first_name')
            ->get(['id', 'id_number', 'first_name', 'last_name', 'full_name']);

        $rows = $students->map(fn (User $u) => [
            'student' => ['id' => $u->id, 'id_number' => $u->id_number, 'full_name' => $u->full_name],
            'record' => ($r = $records->get($u->id)) ? (new AttendanceRecordResource($r))->asStaff()->resolve() : null,
        ]);
        $count = fn (string $s) => $records->where('status', $s)->count();

        return response()->json([
            'data' => $rows->values(),
            'summary' => [
                'students' => $students->count(),
                'present' => $count('present'), 'late' => $count('late'),
                'absent' => $count('absent'), 'excused' => $count('excused'),
                'pending' => $students->count() - $records->count(),
            ],
            'server_now' => now()->toIso8601String(),
        ]);
    }

    private function withExtras(Builder|HasMany $q, User $user, Course $course)
    {
        if ($user->can('manage', $course)) {
            $q->withCount([
                'records',
                'records as present_count' => fn ($r) => $r->where('status', 'present'),
                'records as late_count' => fn ($r) => $r->where('status', 'late'),
                'records as absent_count' => fn ($r) => $r->where('status', 'absent'),
                'records as excused_count' => fn ($r) => $r->where('status', 'excused'),
            ]);
        } else {
            $q->with('myRecord');
        }

        return $q;
    }
}
