<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\GradeCategory;
use App\Services\AuditLogger;
use App\Services\Gradebook;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class GradebookController extends Controller
{
    public function categories(Course $course)
    {
        $this->authorize('view', $course);

        return response()->json(['data' => $course->gradeCategories()->get()->map(fn ($c) => [
            'id' => $c->id, 'name' => $c->name, 'weight' => (float) $c->weight, 'includes_attendance' => $c->includes_attendance,
        ])]);
    }

    /** Replace the whole set at once so the weights can be checked together (they must total 100). */
    public function saveCategories(Request $request, Course $course)
    {
        $this->authorize('manage', $course);
        $data = $request->validate([
            'categories' => ['present', 'array', 'max:12'],
            'categories.*.id' => ['nullable', 'integer', Rule::exists('grade_categories', 'id')->where('course_id', $course->id)],
            'categories.*.name' => ['required', 'string', 'max:100', 'distinct:ignore_case'],
            'categories.*.weight' => ['required', 'numeric', 'min:0', 'max:100'],
            'categories.*.includes_attendance' => ['sometimes', 'boolean'],
        ]);
        $cats = $data['categories'];
        if ($cats && abs(array_sum(array_column($cats, 'weight')) - 100) > 0.001) {
            throw ValidationException::withMessages(['categories' => 'The weights must add up to 100%.']);
        }
        if (count(array_filter($cats, fn ($c) => ! empty($c['includes_attendance']))) > 1) {
            throw ValidationException::withMessages(['categories' => 'Only one category can include attendance.']);
        }

        DB::transaction(function () use ($course, $cats) {
            $keep = array_filter(array_column($cats, 'id'));
            $course->gradeCategories()->whereNotIn('id', $keep)->delete(); // items in removed categories become uncategorized
            // Two passes avoid the unique(course_id, name) clash when names are swapped.
            foreach ($course->gradeCategories()->get() as $c) {
                $c->update(['name' => "__tmp{$c->id}"]);
            }
            foreach (array_values($cats) as $i => $c) {
                $attrs = ['name' => trim($c['name']), 'weight' => $c['weight'], 'includes_attendance' => (bool) ($c['includes_attendance'] ?? false), 'position' => $i];
                empty($c['id']) ? $course->gradeCategories()->create($attrs) : GradeCategory::whereKey($c['id'])->update($attrs);
            }
        });
        AuditLogger::log('gradebook.categories_changed', $course, ['categories' => array_map(fn ($c) => ['name' => $c['name'], 'weight' => $c['weight']], $cats)]);

        return $this->categories($course);
    }

    public function show(Course $course)
    {
        $this->authorize('manage', $course);

        return response()->json([...(new Gradebook($course))->build(), 'server_now' => now()->toIso8601String()]);
    }

    public function export(Course $course)
    {
        $this->authorize('manage', $course);
        $book = (new Gradebook($course))->build();
        AuditLogger::log('gradebook.exported', $course, ['students' => count($book['rows'])]);

        $cats = collect($book['categories']);
        $header = ['ID number', 'Name'];
        foreach ($book['items'] as $i) {
            $header[] = $i['title'].' (/'.$i['max_points'].')';
        }
        foreach ($cats as $c) {
            $header[] = $c['name'].' % (weight '.$c['weight'].')';
        }
        $header[] = 'Course %';

        $safe = fn ($v) => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'".$v : $v;

        return response()->streamDownload(function () use ($book, $cats, $header, $safe) {
            $h = fopen('php://output', 'w');
            fwrite($h, "\xEF\xBB\xBF");
            fputcsv($h, array_map($safe, $header), ',', '"', '');
            foreach ($book['rows'] as $r) {
                $row = [$r['student']['id_number'], $r['student']['full_name']];
                foreach ($book['items'] as $i) {
                    $cell = $r['cells'][$i['key']];
                    $row[] = match ($cell['status']) {
                        'graded', 'missing' => $cell['score'],
                        'submitted' => 'Not graded',
                        default => '',
                    };
                }
                foreach ($cats as $c) {
                    $row[] = $r['categories'][$c['id']] ?? '';
                }
                $row[] = $r['percent'] ?? '';
                fputcsv($h, array_map($safe, $row), ',', '"', '');
            }
            fclose($h);
        }, 'gradebook-'.Str::slug($course->code).'.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    /** The signed-in student's grades in every course they are actively enrolled in. */
    public function mine(Request $request)
    {
        $user = $request->user();
        abort_unless($user->isStudent(), 403, 'Only students have a grade view.');
        $courses = Course::query()->where('is_archived', false)
            ->whereIn('id', $user->enrollments()->where('status', 'active')->select('course_id'))->orderBy('code')->get();

        return response()->json(['data' => $courses->map(function (Course $c) use ($user) {
            $book = (new Gradebook($c))->build($user, studentView: true);

            return ['course' => ['id' => $c->id, 'code' => $c->code, 'title' => $c->title],
                'category_list' => $book['categories'], 'items' => $book['items'], ...$book['rows'][0]];
        })->values(), 'server_now' => now()->toIso8601String()]);
    }
}
