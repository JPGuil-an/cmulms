<?php

use App\Models\Assignment;
use App\Models\Attempt;
use App\Models\AttendanceRecord;
use App\Models\AuditLog;
use App\Models\Quiz;
use App\Models\Submission;

beforeEach(function () {
    $this->teacher = teacher();
    $this->course = courseFor($this->teacher);
    $this->ana = student(['first_name' => 'Ana', 'last_name' => 'Aquino', 'full_name' => 'Ana Aquino']);
    $this->ben = student(['first_name' => 'Ben', 'last_name' => 'Bautista', 'full_name' => 'Ben Bautista']);
    enrol($this->course, $this->ana, $this->ben);
});

function gbAssignment($course, array $attrs = []): Assignment
{
    return Assignment::create(['course_id' => $course->id, 'title' => 'Lab', 'max_points' => 100, 'is_published' => true,
        'published_at' => now(), 'due_at' => now()->subDay(), ...$attrs]);
}

function gbGrade(Assignment $a, $student, float $score, array $attrs = []): void
{
    Submission::create(['assignment_id' => $a->id, 'user_id' => $student->id, 'submitted_at' => now()->subDays(2),
        'score' => $score, 'final_score' => $score, 'graded_at' => now(), ...$attrs]);
}

function gbAttempt(Quiz $quiz, $student, float $score, float $max, int $no = 1): void
{
    Attempt::create(['quiz_id' => $quiz->id, 'user_id' => $student->id, 'attempt_no' => $no, 'status' => 'graded',
        'started_at' => now()->subHour(), 'submitted_at' => now(), 'score' => $score, 'max_score' => $max,
        'disclosure_version' => 'x', 'disclosure_accepted_at' => now()]);
}

function categories($test, array $cats)
{
    return $test->actingAs($test->teacher)->putJson("/api/v1/courses/{$test->course->id}/grade-categories", ['categories' => $cats]);
}

it('requires category weights to total 100 and saves them in order', function () {
    categories($this, [['name' => 'Quizzes', 'weight' => 40], ['name' => 'Labs', 'weight' => 50]])
        ->assertUnprocessable()->assertJsonPath('errors.categories.0', 'The weights must add up to 100%.');
    categories($this, [['name' => 'Quizzes', 'weight' => 40], ['name' => 'quizzes', 'weight' => 60]])->assertUnprocessable();

    $saved = categories($this, [['name' => 'Labs', 'weight' => 60], ['name' => 'Quizzes', 'weight' => 40]])->assertOk()->json('data');
    expect(array_column($saved, 'name'))->toBe(['Labs', 'Quizzes']);

    // Renaming by swapping names keeps ids (no unique-name clash).
    categories($this, [['id' => $saved[0]['id'], 'name' => 'Quizzes', 'weight' => 40], ['id' => $saved[1]['id'], 'name' => 'Labs', 'weight' => 60]])->assertOk();
    expect($this->course->gradeCategories()->pluck('name', 'id')->all())->toBe([$saved[0]['id'] => 'Quizzes', $saved[1]['id'] => 'Labs']);

    // Only staff of the course can change them.
    $this->actingAs($this->ana)->putJson("/api/v1/courses/{$this->course->id}/grade-categories", ['categories' => []])->assertForbidden();
    $this->actingAs(teacher())->getJson("/api/v1/courses/{$this->course->id}/gradebook")->assertForbidden();
    $this->actingAs($this->ana)->getJson("/api/v1/courses/{$this->course->id}/gradebook")->assertForbidden();
});

it('computes weighted grades with missing work as zero only after the due time', function () {
    [$labs, $quizzes] = collect(categories($this, [['name' => 'Labs', 'weight' => 60], ['name' => 'Quizzes', 'weight' => 40]])->json('data'))->pluck('id');

    $lab1 = gbAssignment($this->course, ['title' => 'Lab 1', 'grade_category_id' => $labs]);
    $lab2 = gbAssignment($this->course, ['title' => 'Lab 2', 'grade_category_id' => $labs, 'max_points' => 50]);
    $future = gbAssignment($this->course, ['title' => 'Lab 3', 'grade_category_id' => $labs, 'due_at' => now()->addWeek()]);
    $quiz = publishedQuiz($this->course, [[poolWith($this->course, 10), 10]], ['grade_category_id' => $quizzes, 'scoring_method' => 'highest']);

    gbGrade($lab1, $this->ana, 90);
    gbGrade($lab2, $this->ana, 40);
    gbAttempt($quiz, $this->ana, 6, 10, 1);
    gbAttempt($quiz, $this->ana, 8, 10, 2); // highest kept
    gbGrade($lab1, $this->ben, 70);
    // Ben: Lab 2 past due, nothing submitted -> 0. Lab 3 not due yet -> left out. Quiz still open -> left out.
    Submission::create(['assignment_id' => $future->id, 'user_id' => $this->ben->id, 'submitted_at' => now()]); // submitted, not graded

    $book = $this->actingAs($this->teacher)->getJson("/api/v1/courses/{$this->course->id}/gradebook")->assertOk()->json();
    expect(array_column($book['items'], 'title'))->toBe(['Lab 1', 'Lab 2', 'Lab 3', 'Quiz 1']);
    [$ana, $ben] = $book['rows'];
    expect($ana['student']['full_name'])->toBe('Ana Aquino')
        ->and($ana['categories'][$labs])->toEqual(round(130 / 150 * 100, 2))  // 86.67
        ->and($ana['categories'][$quizzes])->toEqual(80)
        ->and($ana['percent'])->toEqual(round(130 / 150 * 100 * 0.6 + 80 * 0.4, 2))
        ->and($ben['cells']["a{$lab2->id}"]['status'])->toBe('missing')
        ->and($ben['cells']["a{$future->id}"]['status'])->toBe('submitted')
        ->and($ben['categories'][$labs])->toEqual(round(70 / 150 * 100, 2))
        ->and($ben['categories'][$quizzes])->toBeNull()
        // Quizzes have nothing counted for Ben yet, so Labs carries the whole grade.
        ->and($ben['percent'])->toEqual(round(70 / 150 * 100, 2));
});

it('uses total points when there are no categories, and counts attendance when a category takes it', function () {
    $lab = gbAssignment($this->course, ['max_points' => 20]);
    gbGrade($lab, $this->ana, 15);
    $row = $this->actingAs($this->teacher)->getJson("/api/v1/courses/{$this->course->id}/gradebook")->json('rows.0');
    expect($row['percent'])->toEqual(75)->and($row['earned'])->toEqual(15)->and($row['possible'])->toEqual(20);

    $cats = categories($this, [['name' => 'Labs', 'weight' => 50], ['name' => 'Attendance', 'weight' => 50, 'includes_attendance' => true]])->json('data');
    $lab->update(['grade_category_id' => $cats[0]['id']]);
    foreach (['present', 'late', 'absent', 'excused'] as $i => $status) {
        $s = $this->course->attendanceSessions()->create(['created_by' => $this->teacher->id, 'title' => "Day $i",
            'opens_at' => now()->subDays(5 - $i), 'closes_at' => now()->subDays(5 - $i)->addHour(), 'late_after' => now()->subDays(5 - $i)->addMinutes(15),
            'finalized_at' => now()]);
        AttendanceRecord::create(['attendance_session_id' => $s->id, 'user_id' => $this->ana->id, 'status' => $status]);
    }
    $row = $this->actingAs($this->teacher)->getJson("/api/v1/courses/{$this->course->id}/gradebook")->json('rows.0');
    // 2 of 3 counted sessions attended (excused not counted) = 66.67; labs 75; equal weights.
    expect($row['attendance'])->toBe(['attended' => 2, 'sessions' => 3])
        ->and($row['categories'][$cats[1]['id']])->toEqual(66.67)
        ->and($row['percent'])->toEqual(round((75 + 200 / 3) / 2, 2));
});

it('shows students only their own released grades', function () {
    $lab = gbAssignment($this->course, ['title' => 'Lab 1']);
    gbGrade($lab, $this->ana, 80, ['feedback' => 'ok']);
    gbGrade($lab, $this->ben, 50);
    $hidden = publishedQuiz($this->course, [[poolWith($this->course, 4), 4]],
        ['title' => 'Midterm', 'review_settings' => ['show_score' => 'after_close', 'show_answers' => 'never']]);
    gbAttempt($hidden, $this->ana, 1, 4);

    $mine = $this->actingAs($this->ana)->getJson('/api/v1/me/grades')->assertOk()->json('data.0');
    expect($mine['student']['id'])->toBe($this->ana->id)
        ->and($mine['cells']["a{$lab->id}"]['score'])->toEqual(80)
        ->and($mine['cells']["q{$hidden->id}"])->toMatchArray(['score' => null, 'status' => 'hidden'])
        ->and($mine['percent'])->toEqual(80); // the unreleased quiz is not in the total
    expect(json_encode($mine))->not->toContain('Ben');

    $this->actingAs($this->teacher)->getJson('/api/v1/me/grades')->assertForbidden();
});

it('exports the gradebook as CSV and audits it', function () {
    $lab = gbAssignment($this->course, ['title' => '=HYPERLINK("x")']);
    gbGrade($lab, $this->ana, 88);
    $res = $this->actingAs($this->teacher)->get("/api/v1/courses/{$this->course->id}/gradebook/export.csv")->assertOk();
    $csv = $res->streamedContent();
    expect($csv)->toStartWith("\xEF\xBB\xBF")
        ->toContain('Ana Aquino')->toContain('88')
        ->toContain("'=HYPERLINK")
        ->and(AuditLog::where('action', 'gradebook.exported')->count())->toBe(1);
});
