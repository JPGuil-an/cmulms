<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Until the current privacy notice is acknowledged, only the notice itself, me, logout and password
 * change are reachable. The check is on the server, so skipping the screen in the browser does not help.
 */
class EnsurePrivacyAcknowledged
{
    private const ALLOWED = ['api.v1.auth.me', 'api.v1.auth.logout', 'api.v1.auth.change-password', 'api.v1.privacy.acknowledge'];

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user && $user->privacy_ack_version !== config('privacy.version') && ! in_array($request->route()?->getName(), self::ALLOWED, true)) {
            return response()->json([
                'message' => 'Please read and acknowledge the privacy notice to continue.',
                'code' => 'privacy_ack_required',
            ], 403);
        }

        return $next($request);
    }
}
