<?php

use App\Models\AuditLog;
use App\Models\Term;
use App\Models\User;

it('lets an admin create a user and returns a one-time temporary password', function () {
    $this->actingAs(admin());
    $res = $this->postJson('/api/v1/admin/users', [
        'id_number' => 'T-100', 'first_name' => 'Rosa', 'last_name' => 'Lim', 'role' => 'teacher',
    ])->assertCreated();

    expect($res->json('temporary_password'))->toBeString()->toHaveLength(10);
    expect(User::where('id_number', 'T-100')->first()->must_change_password)->toBeTrue();
});

it('audits role changes', function () {
    $this->actingAs(admin());
    $u = student();
    $this->patchJson("/api/v1/admin/users/{$u->id}", ['role' => 'teacher'])->assertOk()->assertJsonPath('user.role', 'teacher');

    $log = AuditLog::where('action', 'user.role_changed')->first();
    expect($log->meta)->toBe(['from' => 'student', 'to' => 'teacher']);
});

it('resets a password and forces a change', function () {
    $this->actingAs(admin());
    $u = student();
    $temp = $this->patchJson("/api/v1/admin/users/{$u->id}", ['reset_password' => true])->json('temporary_password');
    expect($temp)->toBeString();
    expect($u->fresh()->must_change_password)->toBeTrue();
});

it('lists locked users and filters by role', function () {
    $this->actingAs(admin());
    student(['locked_until' => now()->addMinutes(10)]);
    student();
    $this->getJson('/api/v1/admin/users?locked=1')->assertJsonCount(1, 'data');
    $this->getJson('/api/v1/admin/users?role=student')->assertJsonCount(2, 'data');
});

it('manages terms with a single current term', function () {
    $this->actingAs(admin());
    $a = $this->postJson('/api/v1/admin/terms', ['name' => '1st Sem', 'school_year' => '2026-2027', 'semester' => '1st', 'is_current' => true])->assertCreated()->json('id');
    $this->postJson('/api/v1/admin/terms', ['name' => '2nd Sem', 'school_year' => '2026-2027', 'semester' => '2nd', 'is_current' => true])->assertCreated();
    expect(Term::find($a)->is_current)->toBeFalse();
    expect(Term::where('is_current', true)->count())->toBe(1);
});

it('manages sections unique per term', function () {
    $this->actingAs(admin());
    $term = Term::factory()->create();
    $this->postJson('/api/v1/admin/sections', ['term_id' => $term->id, 'code' => 'BSIT-1A'])->assertCreated();
    $this->postJson('/api/v1/admin/sections', ['term_id' => $term->id, 'code' => 'BSIT-1A'])->assertStatus(422);
});

it('shows audit logs to admins', function () {
    $this->actingAs(admin());
    $this->patchJson('/api/v1/admin/users/'.student()->id, ['is_active' => false]);
    $this->getJson('/api/v1/admin/audit-logs?action=user.')->assertOk()->assertJsonPath('data.0.action', 'user.updated');
});
