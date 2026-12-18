<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Updates users.last_activity_at at most once per throttle window, without touching updated_at. */
class TrackLastActivity
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        $user = $request->user();
        if ($user) {
            $window = config('lms.activity_throttle_seconds');
            if (! $user->last_activity_at || $user->last_activity_at->lt(now()->subSeconds($window))) {
                $user->newQuery()->whereKey($user->id)->update(['last_activity_at' => now()]);
            }
        }

        return $response;
    }
}
