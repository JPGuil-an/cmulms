<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void {}

    public function boot(): void
    {
        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(config('lms.api_rate_per_minute'))
            ->by($request->user()?->id ?: $request->ip()));

        // Coarse per-IP flood guard on login (per-account lockout is LoginThrottle). A whole computer lab
        // shares one NAT address, so keep this well above a class size; raise it for load tests.
        RateLimiter::for('login-ip', fn (Request $request) => Limit::perMinute(config('lms.login.ip_per_minute'))->by('login:'.$request->ip()));

        // Exam autosave and event batches: higher, separate budget (used from Phase 4).
        RateLimiter::for('exam', fn (Request $request) => Limit::perMinute(600)
            ->by('exam:'.($request->user()?->id ?: $request->ip())));

        JsonResource::withoutWrapping();
    }
}
