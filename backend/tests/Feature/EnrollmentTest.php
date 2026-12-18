<?php

use App\Models\Section;
use App\Models\Term;

it('enrolls students by ID number and reports unknown IDs', function () {
    $t = teacher();
    $c = courseFor($t);
    $s1 = student();
    $s2 = student();

    $this->actingAs($t)->postJson("/api/v1/courses/{$c->id}/enroll", ['id_numbers' => [$s1->id_number, $s2->id_number, 'NOPE-1']])
        ->assertOk()->assertJsonPath('enrolled', 2)->assertJsonPath('not_found', ['NOPE-1']);

    expect($c->enrollments()->count())->toBe(2);
});

it('does not enroll teachers as students', function () {
    $t = teacher();
    $c = courseFor($t);
    $other = teacher();

    $this->actingAs($t)->postJson("/api/v1/courses/{$c->id}/enroll", ['user_ids' => [$other->id]])
        ->assertJsonPath('enrolled', 0);
});

it('enrolls a whole section by code and links the section to the course', function () {
    $term = Term::factory()->create();
    $t = teacher();
    $c = courseFor($t, ['term_id' => $term->id]);
    $section = Section::factory()->create(['term_id' => $term->id, 'code' => 'BSIT-2A']);
    $students = collect(range(1, 5))->map(fn () => student());
    $section->students()->attach($students->pluck('id'));

    $this->actingAs($t)->postJson("/api/v1/courses/{$c->id}/enroll", ['section_codes' => ['BSIT-2A', 'NOPE']])
        ->assertOk()->assertJsonPath('enrolled', 5)->assertJsonPath('not_found', ['section:NOPE']);

    expect($c->sections()->pluck('code')->all())->toBe(['BSIT-2A']);

    // Re-enrolling is idempotent.
    $this->postJson("/api/v1/courses/{$c->id}/enroll", ['section_codes' => ['BSIT-2A']])->assertOk();
    expect($c->enrollments()->count())->toBe(5);
});

it('returns the roster with last login and activity', function () {
    $t = teacher();
    $c = courseFor($t);
    $s = student(['last_login_at' => now()->subHour()]);
    enrol($c, $s);

    $this->actingAs($t)->getJson("/api/v1/courses/{$c->id}/roster")->assertOk()
        ->assertJsonPath('data.0.user.id_number', $s->id_number)
        ->assertJsonStructure(['data' => [['user' => ['last_login_at', 'last_activity_at'], 'section', 'status']]]);
});
