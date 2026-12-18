<?php

use App\Services\AuditLogger;
use Illuminate\Support\Facades\Route;

it('sends security headers on API responses', function () {
    $res = $this->getJson('/api/v1/health');
    $res->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('X-Frame-Options', 'DENY')
        ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    expect($res->headers->get('Content-Security-Policy'))->toContain("frame-ancestors 'none'")
        ->and($res->headers->get('Cache-Control'))->toContain('no-store');

    $this->actingAs(student())->getJson('/api/v1/auth/me')->assertHeader('X-Frame-Options', 'DENY');
});

it('only allows the frontend origin for CORS', function () {
    $ok = $this->withHeaders(['Origin' => 'http://localhost:5173', 'Access-Control-Request-Method' => 'POST'])->options('/api/v1/auth/login');
    expect($ok->headers->get('Access-Control-Allow-Origin'))->toBe('http://localhost:5173');
    $bad = $this->withHeaders(['Origin' => 'https://evil.example', 'Access-Control-Request-Method' => 'POST'])->options('/api/v1/auth/login');
    // With one allowed origin Laravel always answers with that origin, so a browser on another origin refuses the response.
    expect($bad->headers->get('Access-Control-Allow-Origin'))->not->toBe('https://evil.example');
});

it('throttles every API route', function () {
    $unthrottled = collect(Route::getRoutes()->getRoutes())
        ->filter(fn ($r) => str_starts_with($r->uri(), 'api/'))
        ->reject(fn ($r) => collect($r->gatherMiddleware())->contains(fn ($m) => is_string($m) && str_starts_with($m, 'throttle')))
        ->map(fn ($r) => implode('|', $r->methods()).' '.$r->uri())->values();
    expect($unthrottled->all())->toBe([]);
});

it('protects every non-public API route with authentication', function () {
    $public = ['api/v1/health', 'api/v1/auth/login', 'api/v1/privacy'];
    $open = collect(Route::getRoutes()->getRoutes())
        ->filter(fn ($r) => str_starts_with($r->uri(), 'api/') && ! in_array($r->uri(), $public, true))
        ->reject(fn ($r) => in_array('auth:sanctum', $r->gatherMiddleware(), true))
        ->map(fn ($r) => $r->uri())->values();
    expect($open->all())->toBe([]);
});

it('shows admins the effective system settings and nobody else', function () {
    $this->actingAs(admin())->getJson('/api/v1/admin/system')->assertOk()
        ->assertJsonPath('versions.privacy_notice', config('privacy.version'))
        ->assertJsonPath('retention.exam_integrity_days', 365);
    $this->actingAs(teacher())->getJson('/api/v1/admin/system')->assertForbidden();
});

it('filters the audit log by an inclusive date range', function () {
    $admin = admin();
    AuditLogger::log('test.action', null, [], $admin);
    $today = now()->setTimezone('UTC')->toDateString();
    $this->actingAs($admin)->getJson("/api/v1/admin/audit-logs?action=test.&from={$today}&to={$today}")->assertOk()->assertJsonCount(1, 'data');
    $this->actingAs($admin)->getJson('/api/v1/admin/audit-logs?action=test.&to='.now()->subDay()->toDateString())->assertJsonCount(0, 'data');
});
