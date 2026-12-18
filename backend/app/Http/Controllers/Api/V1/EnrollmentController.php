<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Requests\EnrollRequest;
use App\Http\Resources\RosterEntryResource;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Section;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class EnrollmentController extends Controller
{
    public function store(EnrollRequest $request, Course $course): JsonResponse
    {
        $enrolled = 0;
        $notFound = [];

        DB::transaction(function () use ($request, $course, &$enrolled, &$notFound) {
            $students = User::where('role', Role::Student)
                ->where(fn ($q) => $q->whereIn('id', $request->input('user_ids', []))
                    ->orWhereIn('id_number', $request->input('id_numbers', [])))
                ->get();
            $notFound = array_values(array_diff($request->input('id_numbers', []), $students->pluck('id_number')->all()));

            foreach ($students as $s) {
                $this->enroll($course, $s->id, null);
                $enrolled++;
            }

            foreach ($request->input('section_codes', []) as $code) {
                $section = Section::where('code', $code)
                    ->when($course->term_id, fn ($q) => $q->where('term_id', $course->term_id))
                    ->first();
                if (! $section) {
                    $notFound[] = "section:{$code}";

                    continue;
                }
                $course->sections()->syncWithoutDetaching([$section->id]);
                foreach ($section->students()->where('role', Role::Student)->pluck('users.id') as $userId) {
                    $this->enroll($course, $userId, $section->id);
                    $enrolled++;
                }
            }
        });

        AuditLogger::log('course.enrolled', $course, ['count' => $enrolled, 'input' => $request->validated()]);

        return response()->json(['enrolled' => $enrolled, 'not_found' => $notFound]);
    }

    public function destroy(Course $course, User $user): JsonResponse
    {
        $this->authorize('manage', $course);
        $updated = Enrollment::where('course_id', $course->id)->where('user_id', $user->id)->update(['status' => 'dropped']);
        abort_unless($updated, 404, 'Enrollment not found.');
        AuditLogger::log('course.unenrolled', $course, ['user_id' => $user->id]);

        return response()->json(['message' => 'Student dropped from the course.']);
    }

    public function roster(Request $request, Course $course)
    {
        $this->authorize('manage', $course);

        $q = $course->enrollments()->with(['user', 'section'])
            ->when(! $request->boolean('include_dropped'), fn ($q) => $q->where('status', 'active'))
            ->join('users', 'users.id', '=', 'enrollments.user_id')
            ->select('enrollments.*')
            ->when($request->filled('section'), fn ($q) => $q->whereHas('section', fn ($s) => $s->where('code', $request->string('section'))))
            ->when($request->filled('q'), function ($q) use ($request) {
                $term = '%'.$request->string('q').'%';
                $q->where(fn ($w) => $w->where('users.full_name', 'like', $term)->orWhere('users.id_number', 'like', $term));
            })
            ->orderBy('users.last_name')->orderBy('users.first_name');

        return RosterEntryResource::collection($q->paginate(min(500, $request->integer('per_page', 100))));
    }

    private function enroll(Course $course, int $userId, ?int $sectionId): void
    {
        $e = Enrollment::firstOrNew(['course_id' => $course->id, 'user_id' => $userId]);
        $e->status = 'active';
        if ($sectionId || ! $e->exists) {
            $e->section_id = $sectionId ?? $e->section_id;
        }
        $e->save();
    }
}
