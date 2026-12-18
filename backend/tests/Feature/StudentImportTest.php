<?php

use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\Section;
use App\Models\Term;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('local');
    $this->term = Term::factory()->create();
    Section::factory()->create(['term_id' => $this->term->id, 'code' => 'BSIT-1A']);
    Section::factory()->create(['term_id' => $this->term->id, 'code' => 'BSIT-1B']);
    $this->teacher = teacher();
});

function csvFile(string $body, string $name = 'students.csv'): UploadedFile
{
    return UploadedFile::fake()->createWithContent($name, $body);
}

function previewCsv(string $body, array $extra = [])
{
    return test()->actingAs(test()->teacher)->post('/api/v1/imports/students/preview',
        ['file' => csvFile($body), ...$extra], ['Accept' => 'application/json']);
}

it('previews without writing users, then imports on confirm', function () {
    $csv = "full_name,id_number,section_code\r\nJuan Dela Cruz,2026-00001,BSIT-1A\r\n\"Santos, Maria\",2026-00002,bsit-1b\r\n";

    $preview = previewCsv($csv)->assertCreated()
        ->assertJsonPath('status', 'previewed')
        ->assertJsonPath('preview.valid_count', 2)
        ->assertJsonPath('preview.create_count', 2);
    expect(User::where('role', Role::Student)->count())->toBe(0);

    $id = $preview->json('id');
    $this->postJson("/api/v1/imports/students/{$id}/confirm")->assertOk();

    $this->getJson("/api/v1/imports/{$id}")->assertJsonPath('status', 'completed')
        ->assertJsonPath('result.created', 2);

    $juan = User::where('id_number', '2026-00001')->first();
    expect($juan->first_name)->toBe('Juan')
        ->and($juan->last_name)->toBe('Dela Cruz')
        ->and($juan->must_change_password)->toBeTrue()
        ->and($juan->sections()->first()->code)->toBe('BSIT-1A');

    $maria = User::where('id_number', '2026-00002')->first();
    expect($maria->first_name)->toBe('Maria')->and($maria->last_name)->toBe('Santos');
    expect(AuditLog::where('action', 'import.confirmed')->exists())->toBeTrue();
});

it('imports 490 of 500 rows with 10 bad rows, produces an error report, and re-upload creates no duplicates (AC 3)', function () {
    $lines = ['full_name,id_number,section_code'];
    for ($i = 1; $i <= 490; $i++) {
        $lines[] = sprintf('Student%03d Tester,2026-%05d,%s', $i, $i, $i % 2 ? 'BSIT-1A' : 'BSIT-1B');
    }
    // 10 bad rows
    $lines[] = ',2026-90001,BSIT-1A';                   // blank name
    $lines[] = 'No Section,2026-90002,';                // blank section
    $lines[] = 'Unknown Section,2026-90003,ZZZ-9';      // unknown section
    $lines[] = 'Dup Entry,2026-00001,BSIT-1A';          // duplicate ID in file
    $lines[] = 'Bad Id,2026 00005!,BSIT-1A';            // malformed ID
    $lines[] = 'Too,Many,Columns,Here';                 // malformed row
    $lines[] = 'Mononym,2026-90007,BSIT-1A';            // single-word name
    $lines[] = 'Dup Entry2,2026-00002,BSIT-1B';         // duplicate ID in file
    $lines[] = 'Missing Cols';                          // malformed row
    $teacherAccount = teacher(['id_number' => 'T-0001']);
    $lines[] = 'Teacher Clash,T-0001,BSIT-1A';          // belongs to a non-student
    $csv = implode("\n", $lines)."\n";

    $id = previewCsv($csv)->assertCreated()
        ->assertJsonPath('total_rows', 500)
        ->assertJsonPath('error_rows', 10)
        ->assertJsonPath('preview.valid_count', 490)
        ->json('id');

    $this->postJson("/api/v1/imports/students/{$id}/confirm")->assertOk();
    $batch = $this->getJson("/api/v1/imports/{$id}")->assertJsonPath('result.created', 490)->json();
    expect($batch['error_rows'])->toBe(10);
    expect(User::where('role', Role::Student)->count())->toBe(490);

    $report = $this->get("/api/v1/imports/{$id}/errors.csv")->assertOk()->streamedContent();
    expect(substr_count(trim($report), "\n"))->toBe(10);   // header + 10 rows
    expect($report)->toContain('Unknown section code')->toContain('Duplicate ID number');

    // Credentials are downloadable exactly once.
    $creds = $this->get("/api/v1/imports/{$id}/credentials.csv")->assertOk()->getContent();
    expect(substr_count(trim($creds), "\n"))->toBe(490);
    $this->get("/api/v1/imports/{$id}/credentials.csv", ['Accept' => 'application/json'])->assertStatus(410);

    // Re-upload: everything becomes an update, nothing duplicates.
    $id2 = previewCsv($csv)->assertJsonPath('preview.update_count', 490)->assertJsonPath('preview.create_count', 0)->json('id');
    $this->postJson("/api/v1/imports/students/{$id2}/confirm")->assertOk();
    $this->getJson("/api/v1/imports/{$id2}")->assertJsonPath('result.updated', 490)->assertJsonPath('result.created', 0);
    expect(User::where('role', Role::Student)->count())->toBe(490);
    expect($teacherAccount->fresh()->role)->toBe(Role::Teacher);
});

it('updates names on re-import without resetting passwords', function () {
    $id = previewCsv("full_name,id_number,section_code\nJuan Cruz,S-1,BSIT-1A\n")->json('id');
    $this->postJson("/api/v1/imports/students/{$id}/confirm");
    $hash = User::where('id_number', 'S-1')->value('password');

    $id = previewCsv("full_name,id_number,section_code\nJuan Dela Cruz,S-1,BSIT-1A\n")->json('id');
    $this->postJson("/api/v1/imports/students/{$id}/confirm");

    $u = User::where('id_number', 'S-1')->first();
    expect($u->last_name)->toBe('Dela Cruz')->and($u->password)->toBe($hash);
});

it('auto-creates unknown sections only when asked', function () {
    $csv = "full_name,id_number,section_code\nAna Reyes,S-9,BSCS-3C\n";
    previewCsv($csv)->assertJsonPath('error_rows', 1);

    $id = previewCsv($csv, ['auto_create_sections' => 1])->assertJsonPath('preview.new_sections', ['BSCS-3C'])->json('id');
    $this->postJson("/api/v1/imports/students/{$id}/confirm");
    expect(Section::where('code', 'BSCS-3C')->where('term_id', $this->term->id)->exists())->toBeTrue();
});

it('enrolls imported students into a course when course_id is given', function () {
    $course = courseFor($this->teacher);
    $id = previewCsv("full_name,id_number,section_code\nAna Reyes,S-9,BSIT-1A\n", ['course_id' => $course->id])->json('id');
    $this->postJson("/api/v1/imports/students/{$id}/confirm");
    expect($course->enrollments()->count())->toBe(1);
});

it('rejects a file without the required header', function () {
    previewCsv("name,id\nA B,1\n")->assertStatus(422)->assertJsonValidationErrors('file');
});

it('does not let a teacher import into someone else\'s course or see their batch', function () {
    $other = courseFor(teacher());
    previewCsv("full_name,id_number,section_code\nA B,S-1,BSIT-1A\n", ['course_id' => $other->id])->assertForbidden();

    $id = previewCsv("full_name,id_number,section_code\nA B,S-1,BSIT-1A\n")->json('id');
    $this->actingAs(teacher())->getJson("/api/v1/imports/{$id}")->assertForbidden();
    $this->actingAs(student())->getJson("/api/v1/imports/{$id}")->assertForbidden();
});

it('cannot confirm twice', function () {
    $id = previewCsv("full_name,id_number,section_code\nA B,S-1,BSIT-1A\n")->json('id');
    $this->postJson("/api/v1/imports/students/{$id}/confirm")->assertOk();
    $this->postJson("/api/v1/imports/students/{$id}/confirm")->assertStatus(409);
});
