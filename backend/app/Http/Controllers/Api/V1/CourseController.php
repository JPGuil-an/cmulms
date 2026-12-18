<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreCourseRequest;
use App\Http\Requests\UpdateCourseRequest;
use App\Http\Resources\CourseResource;
use App\Models\Course;
use App\Models\Term;
use App\Services\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class CourseController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $courses = Course::visibleTo($request->user())
            ->with(['term', 'teacher'])
            ->withCount(['enrollments' => fn ($q) => $q->where('status', 'active')])
            ->when(! $request->boolean('include_archived'), fn ($q) => $q->where('is_archived', false))
            ->when($request->filled('term_id'), fn ($q) => $q->where('term_id', $request->integer('term_id')))
            ->orderBy('code')
            ->paginate(min(100, $request->integer('per_page', 50)));

        return CourseResource::collection($courses);
    }

    public function store(StoreCourseRequest $request): CourseResource
    {
        $data = $request->validated();
        $course = Course::create([
            ...$data,
            'term_id' => $data['term_id'] ?? Term::current()?->id,
            'teacher_id' => $data['teacher_id'] ?? $request->user()->id,
        ]);
        AuditLogger::log('course.created', $course);

        return new CourseResource($course->load(['term', 'teacher']));
    }

    public function show(Request $request, Course $course): CourseResource
    {
        $this->authorize('view', $course);

        return new CourseResource($course->load(['term', 'teacher', 'coTeachers', 'sections'])
            ->loadCount(['enrollments' => fn ($q) => $q->where('status', 'active')]));
    }

    public function update(UpdateCourseRequest $request, Course $course): CourseResource
    {
        $data = $request->validated();
        $course->update(collect($data)->except('co_teacher_ids')->all());
        if (array_key_exists('co_teacher_ids', $data)) {
            $course->coTeachers()->sync(array_diff($data['co_teacher_ids'], [$course->teacher_id]));
        }
        AuditLogger::log('course.updated', $course, ['fields' => array_keys($data)]);

        return new CourseResource($course->load(['term', 'teacher', 'coTeachers', 'sections']));
    }

    public function destroy(Course $course)
    {
        $this->authorize('delete', $course);
        $course->delete();
        AuditLogger::log('course.deleted', $course);

        return response()->noContent();
    }
}
