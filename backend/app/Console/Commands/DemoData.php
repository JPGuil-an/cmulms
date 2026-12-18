<?php

namespace App\Console\Commands;

use App\Enums\Role;
use App\Models\Course;
use App\Models\Section;
use App\Models\Term;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Dummy teachers, sections, courses and students for demos and manual testing, with a credentials CSV.
 * Runs on top of the base seeder (php artisan db:seed). Safe to run again: accounts are matched by ID
 * number and get new passwords. Refuses to run in production.
 */
class DemoData extends Command
{
    protected $signature = 'lms:demo-data
        {--teachers=6 : Extra teachers (T-1001 ...)}
        {--students=180 : Extra students (2026-10001 ...)}
        {--password= : One password for every generated account (default: a random password each)}
        {--output=storage/app/demo-credentials.csv : Credentials file, relative to backend/}';

    protected $description = 'Generate dummy teachers, students, sections and courses, and write their sign-in credentials (not in production)';

    private const SUBJECTS = [
        ['IT 101', 'Introduction to Computing'], ['IT 102', 'Computer Programming 1'], ['IT 103', 'Computer Programming 2'],
        ['CS 221', 'Discrete Structures'], ['IT 223', 'Web Systems and Technologies'], ['IT 231', 'Systems Analysis and Design'],
        ['IT 311', 'Networking 1'], ['CS 312', 'Design and Analysis of Algorithms'], ['IT 321', 'Information Assurance and Security'],
        ['CS 322', 'Operating Systems'], ['IT 331', 'Human-Computer Interaction'], ['IT 412', 'Capstone Project 1'],
    ];

    private const FIRST = ['Juan', 'Jose', 'Mark', 'John Paul', 'Christian', 'Carlo', 'Paolo', 'Miguel', 'Rafael', 'Angelo', 'Kenneth', 'Jerome',
        'Joshua', 'Renz', 'Bryan', 'Gabriel', 'Nathaniel', 'Rodel', 'Arnel', 'Ramil', 'Maria', 'Ana', 'Kristine', 'Angelica', 'Mary Joy',
        'Princess', 'Jasmine', 'Camille', 'Patricia', 'Nicole', 'Bea', 'Andrea', 'Kimberly', 'Rhea', 'Joy', 'Grace', 'Liza', 'Rosalie',
        'Mae', 'Shaira'];

    private const LAST = ['Dela Cruz', 'Garcia', 'Reyes', 'Ramos', 'Mendoza', 'Santos', 'Flores', 'Gonzales', 'Bautista', 'Villanueva',
        'Fernandez', 'Cruz', 'De Guzman', 'Lopez', 'Perez', 'Castillo', 'Francisco', 'Rivera', 'Aquino', 'Castro', 'Sanchez', 'Torres',
        'De Leon', 'Domingo', 'Martinez', 'Rodriguez', 'Santiago', 'Soriano', 'Navarro', 'Pascual', 'Salazar', 'Mercado', 'Tolentino',
        'Valdez', 'Gutierrez', 'Manalo', 'Dumaguing', 'Lumbay', 'Pagaduan', 'Sumagaysay'];

    private const SECTIONS = ['BSIT-1A', 'BSIT-1B', 'BSIT-3A', 'BSIT-3B', 'BSCS-1A', 'BSCS-3A'];

    public function handle(): int
    {
        if (app()->environment('production')) {
            $this->error('Refusing to run in production.');

            return self::FAILURE;
        }
        $term = Term::where('is_current', true)->first();
        if (! $term) {
            $this->error('No current term. Run php artisan db:seed first.');

            return self::FAILURE;
        }

        mt_srand(2026); // same names every run
        $shared = (string) $this->option('password');
        if ($shared !== '' && strlen($shared) < 8) {
            $this->error('--password must be at least 8 characters.');

            return self::FAILURE;
        }
        $nT = max(0, (int) $this->option('teachers'));
        $nS = max(0, (int) $this->option('students'));
        $rows = [];

        $make = function (string $id, Role $role) use ($shared, &$rows) {
            $first = self::FIRST[mt_rand(0, count(self::FIRST) - 1)];
            $last = self::LAST[mt_rand(0, count(self::LAST) - 1)];
            $password = $shared !== '' ? $shared : self::password();
            $slug = fn (string $v) => strtolower(preg_replace('/[^a-z]/i', '', $v));
            $email = $slug($first).'.'.$slug($last).'.'.strtolower(preg_replace('/[^a-z0-9]/i', '', $id)).'@demo.cmu-lms.test';
            $user = User::updateOrCreate(['id_number' => $id], [
                'first_name' => $first, 'last_name' => $last, 'full_name' => "{$first} {$last}", 'email' => $email,
                'password' => Hash::make($password), 'role' => $role, 'must_change_password' => false, 'is_active' => true,
                'locked_until' => null,
            ]);
            $rows[$id] = ['role' => $role->value, 'id_number' => $id, 'full_name' => $user->full_name, 'email' => $email, 'password' => $password, 'details' => ''];

            return $user;
        };

        DB::transaction(function () use ($term, $nT, $nS, $make, &$rows) {
            $sections = collect(self::SECTIONS)->map(fn ($code) => Section::firstOrCreate(['term_id' => $term->id, 'code' => $code], ['name' => $code]));

            $students = collect();
            for ($i = 1; $i <= $nS; $i++) {
                $s = $make(sprintf('2026-%05d', 10000 + $i), Role::Student);
                $section = $sections[($i - 1) % $sections->count()];
                $s->sections()->syncWithoutDetaching([$section->id]);
                $rows[$s->id_number]['details'] = $section->code;
                $students->push($s);
            }

            for ($i = 1; $i <= $nT; $i++) {
                $t = $make(sprintf('T-%04d', 1000 + $i), Role::Teacher);
                $taught = [];
                foreach ([2 * ($i - 1), 2 * ($i - 1) + 1] as $k) {
                    [$code, $title] = self::SUBJECTS[$k % count(self::SUBJECTS)];
                    $course = Course::firstOrCreate(['code' => $code, 'term_id' => $term->id], ['title' => $title, 'teacher_id' => $t->id]);
                    // Each course takes two sections; every student there is enrolled.
                    foreach ([$sections[$k % $sections->count()], $sections[($k + 3) % $sections->count()]] as $section) {
                        $course->sections()->syncWithoutDetaching([$section->id]);
                        foreach ($section->students()->pluck('users.id') as $uid) {
                            $course->enrollments()->updateOrCreate(['user_id' => $uid], ['section_id' => $section->id, 'status' => 'active']);
                        }
                    }
                    $taught[] = $course->code;
                }
                $rows[$t->id_number]['details'] = implode('; ', $taught);
            }
        });

        $path = base_path((string) $this->option('output'));
        @mkdir(dirname($path), 0775, true);
        $h = fopen($path, 'w');
        fwrite($h, "\xEF\xBB\xBF");
        fputcsv($h, ['Role', 'ID number', 'Name', 'Email', 'Password', 'Section / courses'], ',', '"', '');
        foreach ([['admin', 'ADMIN-001'], ['teacher', 'T-0001'], ['teacher', 'T-0002'], ['student', '2026-00001 ... 2026-00060']] as [$role, $id]) {
            fputcsv($h, [$role, $id, '(base seeder account)', '', 'password123', 'from php artisan db:seed'], ',', '"', '');
        }
        foreach (collect($rows)->sortBy(fn ($r) => [$r['role'] === 'teacher' ? 0 : 1, $r['id_number']]) as $r) {
            fputcsv($h, [$r['role'], $r['id_number'], $r['full_name'], $r['email'], $r['password'], $r['details']], ',', '"', '');
        }
        fclose($h);

        $this->info("{$nT} teacher(s) and {$nS} student(s) ready; courses: ".Course::where('term_id', $term->id)->count().'.');
        $this->line("Credentials: {$path}");
        $this->warn('Demo data only: this file holds plain-text passwords. Do not use these accounts or this file on a real server.');

        return self::SUCCESS;
    }

    /** 10 characters without look-alikes (0/O, 1/l/I). */
    private static function password(): string
    {
        $alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $p = '';
        for ($i = 0; $i < 10; $i++) {
            $p .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }

        return $p;
    }
}
