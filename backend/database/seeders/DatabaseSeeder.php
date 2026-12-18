<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Models\ActivityProgress;
use App\Models\AttendanceSession;
use App\Models\Course;
use App\Models\Post;
use App\Models\Section;
use App\Models\Term;
use App\Models\User;
use App\Services\AttendanceService;
use App\Services\PostService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

/**
 * Demo data (SPEC §9): 1 admin, 2 teachers, 3 sections, 60 students, 2 courses.
 * Every demo account uses the password "password123". Never run this in production.
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $pw = Hash::make('password123');
        $make = fn (string $id, string $first, string $last, Role $role) => User::updateOrCreate(
            ['id_number' => $id],
            ['first_name' => $first, 'last_name' => $last, 'full_name' => "$first $last",
                'password' => $pw, 'role' => $role, 'must_change_password' => false, 'is_active' => true]
        );

        $make('ADMIN-001', 'System', 'Administrator', Role::Admin);
        $t1 = $make('T-0001', 'Maria', 'Santos', Role::Teacher);
        $t2 = $make('T-0002', 'Jose', 'Reyes', Role::Teacher);

        $term = Term::updateOrCreate(
            ['school_year' => '2026-2027', 'semester' => '2nd'],
            ['name' => '2nd Semester 2026-2027', 'starts_on' => '2027-01-11', 'ends_on' => '2027-05-28', 'is_current' => true]
        );

        $sections = collect(['BSIT-2A', 'BSIT-2B', 'BSCS-2A'])->map(
            fn ($code) => Section::firstOrCreate(['term_id' => $term->id, 'code' => $code], ['name' => $code])
        );

        $firsts = ['Juan', 'Maria', 'Jose', 'Ana', 'Pedro', 'Rosa', 'Carlo', 'Liza', 'Mark', 'Joy', 'Paolo', 'Grace'];
        $lasts = ['Dela Cruz', 'Garcia', 'Bautista', 'Mendoza', 'Ramos', 'Villanueva', 'Aquino', 'Castillo', 'Flores', 'Navarro'];

        for ($i = 1; $i <= 60; $i++) {
            $s = $make(sprintf('2026-%05d', $i), $firsts[$i % count($firsts)], $lasts[$i % count($lasts)], Role::Student);
            $s->sections()->syncWithoutDetaching([$sections[($i - 1) % 3]->id]);
        }

        $c1 = Course::firstOrCreate(['code' => 'IT 221', 'term_id' => $term->id],
            ['title' => 'Database Management Systems', 'teacher_id' => $t1->id]);
        $c2 = Course::firstOrCreate(['code' => 'CS 211', 'term_id' => $term->id],
            ['title' => 'Data Structures and Algorithms', 'teacher_id' => $t2->id]);

        $this->enrolSection($c1, $sections[0]);
        $this->enrolSection($c1, $sections[1]);
        $this->enrolSection($c2, $sections[2]);
        $c2->coTeachers()->syncWithoutDetaching([$t1->id]);

        $this->seedClassSpace($c1, $c2, $t1, $t2);
        $this->seedAttendance($c1, $c2, $t1, $t2);
    }

    /**
     * One finished session (with self check-ins but no photos, absentees recorded), one open now
     * with an access code, and one tomorrow with a rotating code.
     */
    private function seedAttendance(Course $c1, Course $c2, User $t1, User $t2): void
    {
        if (AttendanceSession::exists()) {
            return;
        }
        $svc = app(AttendanceService::class);
        $tz = config('lms.timezone');

        $start = now($tz)->subDay()->setTime(9, 0);
        $past = $svc->create($c1, $t1, ['title' => 'Lecture: Week 1', 'opens_at' => $start, 'closes_at' => $start->copy()->addMinutes(30),
            'late_after' => $start->copy()->addMinutes(10)]);
        foreach ($c1->activeStudents()->orderBy('id')->limit(30)->get() as $i => $u) {
            $at = $start->copy()->addMinutes($i % 6 === 0 ? 14 : 2 + $i % 7);
            $record = $past->records()->create(['user_id' => $u->id, 'status' => $past->statusAt($at), 'submitted_at' => $at,
                'ip' => '10.0.0.'.(20 + $i), 'user_agent' => 'Seeder (no photo)']);
            ActivityProgress::create(['activity_id' => $past->activity_id, 'user_id' => $u->id,
                'status' => $record->status === 'late' ? 'late' : 'done', 'started_at' => $at, 'completed_at' => $at]);
        }
        $svc->finalizeDue();

        $svc->create($c1, $t1, ['title' => 'Lecture: Week 2', 'opens_at' => now()->subMinutes(5), 'closes_at' => now()->addHours(2),
            'late_after' => now()->addMinutes(15), 'requires_code' => true]);

        $lab = now($tz)->addDay()->setTime(13, 0);
        $svc->create($c2, $t2, ['title' => 'Lab 1 attendance', 'opens_at' => $lab, 'closes_at' => $lab->copy()->addMinutes(45),
            'late_after' => $lab->copy()->addMinutes(15), 'requires_code' => true, 'code_rotates_minutes' => 1]);
    }

    /** A few posts and readings so the stream and dashboard have something to show. */
    private function seedClassSpace(Course $c1, Course $c2, User $t1, User $t2): void
    {
        if (Post::exists()) {
            return;
        }
        $svc = app(PostService::class);
        $svc->create($c1, $t1, ['type' => 'announcement', 'title' => 'Welcome to IT 221', 'is_pinned' => true,
            'body' => "Welcome! Please read the course syllabus under Materials.\nConsultation hours: Tuesdays 1-3 PM."]);
        $svc->create($c1, $t1, ['type' => 'material', 'title' => 'Course syllabus', 'body' => 'Grading system, policies and schedule.',
            'to_read' => true, 'due_at' => now()->subDay()]);
        $svc->create($c1, $t1, ['type' => 'material', 'title' => 'Chapter 1: The relational model', 'body' => 'Read sections 1.1 to 1.4.',
            'to_read' => true, 'due_at' => now()->addHours(30)]);
        $svc->create($c1, $t1, ['type' => 'material', 'title' => 'Chapter 2: ER modeling', 'body' => 'Read before our lab session.',
            'to_read' => true, 'due_at' => now()->addDays(6)]);
        $svc->create($c1, $t1, ['type' => 'announcement', 'title' => 'Quiz 1 next week', 'publish_at' => now()->addDay(),
            'body' => 'Quiz 1 covers chapters 1 and 2. (Scheduled post: students see it tomorrow.)']);
        $svc->create($c2, $t2, ['type' => 'material', 'title' => 'Big-O notation primer', 'body' => 'Short reading on asymptotic analysis.',
            'to_read' => true, 'due_at' => now(config('lms.timezone'))->addDays(3)->setTime(23, 59)]);
    }

    private function enrolSection(Course $course, Section $section): void
    {
        $course->sections()->syncWithoutDetaching([$section->id]);
        foreach ($section->students as $s) {
            $course->enrollments()->updateOrCreate(['user_id' => $s->id], ['section_id' => $section->id, 'status' => 'active']);
        }
    }
}
