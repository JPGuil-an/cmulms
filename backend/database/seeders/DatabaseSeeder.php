<?php

namespace Database\Seeders;

use App\Enums\Role;
use App\Models\Course;
use App\Models\Section;
use App\Models\Term;
use App\Models\User;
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
    }

    private function enrolSection(Course $course, Section $section): void
    {
        $course->sections()->syncWithoutDetaching([$section->id]);
        foreach ($section->students as $s) {
            $course->enrollments()->updateOrCreate(['user_id' => $s->id], ['section_id' => $section->id, 'status' => 'active']);
        }
    }
}
