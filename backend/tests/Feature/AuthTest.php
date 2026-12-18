<?php

use App\Models\AuditLog;

beforeEach(function () {
    // Treat requests as coming from the SPA so Sanctum starts a session.
    $this->withHeader('Referer', 'http://localhost');
});

function login(string $id, string $pw = 'password123')
{
    return test()->postJson('/api/v1/auth/login', ['id_number' => $id, 'password' => $pw]);
}

it('logs in with ID number and password and records last login', function () {
    $u = student();

    login($u->id_number)->assertOk()
        ->assertJsonPath('user.id_number', $u->id_number)
        ->assertJsonStructure(['user', 'server_now']);

    expect($u->fresh()->last_login_at)->not->toBeNull();
    expect(AuditLog::where('action', 'login.success')->count())->toBe(1);
});

it('returns a generic message with remaining attempts on failure', function () {
    $u = student();

    login($u->id_number, 'wrong')->assertStatus(422)
        ->assertJsonPath('message', 'Invalid ID number or password.')
        ->assertJsonPath('attempts_remaining', 2);

    login('does-not-exist', 'wrong')->assertStatus(422)
        ->assertJsonPath('message', 'Invalid ID number or password.');
});

it('locks the account for 15 minutes after 3 failed attempts and an admin can unlock (AC 1)', function () {
    $u = student();

    login($u->id_number, 'bad1')->assertStatus(422);
    login($u->id_number, 'bad2')->assertStatus(422)->assertJsonPath('attempts_remaining', 1);
    login($u->id_number, 'bad3')->assertStatus(423)->assertJsonStructure(['locked_until', 'retry_after_seconds']);

    // Correct password is still refused while locked.
    login($u->id_number)->assertStatus(423);
    expect($u->fresh()->isLocked())->toBeTrue();
    expect(AuditLog::where('action', 'login.lockout')->count())->toBe(1);

    // Still locked 14 minutes later, unlocked after 15.
    $this->travel(14)->minutes();
    login($u->id_number)->assertStatus(423);

    // Admin unlocks early.
    $this->actingAs(admin())->postJson("/api/v1/admin/users/{$u->id}/unlock")->assertOk()
        ->assertJsonPath('user.is_locked', false);
    auth()->forgetGuards();

    login($u->id_number)->assertOk();
    expect(AuditLog::where('action', 'user.unlocked')->count())->toBe(1);
});

it('lifts the lock by itself after 15 minutes', function () {
    $u = student();
    foreach (['a', 'b', 'c'] as $p) {
        login($u->id_number, $p);
    }
    login($u->id_number)->assertStatus(423);

    $this->travel(16)->minutes();
    login($u->id_number)->assertOk();
});

it('resets the failure count after a successful login', function () {
    $u = student();
    login($u->id_number, 'bad')->assertStatus(422);
    login($u->id_number, 'bad')->assertStatus(422);
    login($u->id_number)->assertOk();
    auth()->forgetGuards();
    login($u->id_number, 'bad')->assertJsonPath('attempts_remaining', 2);
});

it('refuses disabled accounts', function () {
    $u = student(['is_active' => false]);
    login($u->id_number)->assertForbidden();
});

it('blocks everything except change-password until a forced change is done', function () {
    $u = student(['must_change_password' => true]);
    $this->actingAs($u);

    $this->getJson('/api/v1/courses')->assertForbidden()->assertJsonPath('code', 'password_change_required');
    $this->getJson('/api/v1/auth/me')->assertOk();

    $this->postJson('/api/v1/auth/change-password', [
        'current_password' => 'password123',
        'password' => 'newpass456',
        'password_confirmation' => 'newpass456',
    ])->assertOk()->assertJsonPath('user.must_change_password', false);

    $this->getJson('/api/v1/courses')->assertOk();
    expect(AuditLog::where('action', 'password.changed')->count())->toBe(1);
});

it('validates the new password', function () {
    $this->actingAs(student());

    $this->postJson('/api/v1/auth/change-password', [
        'current_password' => 'password123', 'password' => 'short1', 'password_confirmation' => 'short1',
    ])->assertStatus(422)->assertJsonValidationErrors('password');

    $this->postJson('/api/v1/auth/change-password', [
        'current_password' => 'nope', 'password' => 'newpass456', 'password_confirmation' => 'newpass456',
    ])->assertStatus(422)->assertJsonValidationErrors('current_password');
});

it('requires authentication', function () {
    $this->getJson('/api/v1/auth/me')->assertUnauthorized()->assertJsonPath('message', 'Unauthenticated.');
});

it('updates last_activity_at at most once per throttle window', function () {
    $u = student();
    $this->actingAs($u)->getJson('/api/v1/auth/me')->assertOk();
    $first = $u->fresh()->last_activity_at;
    expect($first)->not->toBeNull();

    $this->travel(10)->seconds();
    $this->actingAs($u->fresh())->getJson('/api/v1/auth/me');
    expect($u->fresh()->last_activity_at->equalTo($first))->toBeTrue();

    $this->travel(2)->minutes();
    $this->actingAs($u->fresh())->getJson('/api/v1/auth/me');
    expect($u->fresh()->last_activity_at->gt($first))->toBeTrue();
});

it('logs out', function () {
    $u = student();
    login($u->id_number)->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertOk();
    expect(AuditLog::where('action', 'logout')->count())->toBe(1);
});
