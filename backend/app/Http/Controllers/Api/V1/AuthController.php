<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\ChangePasswordRequest;
use App\Http\Requests\LoginRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\LoginThrottle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function __construct(private LoginThrottle $throttle) {}

    public function login(LoginRequest $request): JsonResponse
    {
        $idNumber = trim($request->string('id_number'));
        $ip = (string) $request->ip();
        $user = User::where('id_number', $idNumber)->first();

        if ($seconds = $this->throttle->lockedFor($idNumber, $ip, $user)) {
            return $this->locked($seconds);
        }

        if (! $user || ! Hash::check($request->string('password'), $user->password)) {
            [$remaining, $lockedSeconds] = $this->throttle->fail($idNumber, $ip, $user);
            AuditLogger::log('login.failed', $user, ['id_number' => $idNumber, 'attempts_remaining' => $remaining], $user);

            if ($lockedSeconds) {
                AuditLogger::log('login.lockout', $user, ['id_number' => $idNumber, 'seconds' => $lockedSeconds], $user);

                return $this->locked($lockedSeconds);
            }

            return response()->json([
                'message' => 'Invalid ID number or password.',
                'errors' => ['id_number' => ['Invalid ID number or password.']],
                'attempts_remaining' => $remaining,
            ], 422);
        }

        if (! $user->is_active) {
            AuditLogger::log('login.inactive', $user, [], $user);

            return response()->json(['message' => 'This account is disabled. Please contact the administrator.'], 403);
        }

        $this->throttle->clear($idNumber, $ip);
        Auth::guard('web')->login($user);
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        $user->forceFill(['last_login_at' => now(), 'last_activity_at' => now(), 'locked_until' => null])->save();
        AuditLogger::log('login.success', $user, [], $user);

        return $this->userPayload($user);
    }

    public function logout(Request $request): JsonResponse
    {
        AuditLogger::log('logout', $request->user());
        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['message' => 'Logged out.']);
    }

    public function me(Request $request): JsonResponse
    {
        return $this->userPayload($request->user());
    }

    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        $user = $request->user();
        if (! Hash::check($request->string('current_password'), $user->password)) {
            return response()->json([
                'message' => 'The current password is incorrect.',
                'errors' => ['current_password' => ['The current password is incorrect.']],
            ], 422);
        }

        $user->forceFill([
            'password' => Hash::make($request->string('password')),
            'must_change_password' => false,
            'password_changed_at' => now(),
        ])->save();

        AuditLogger::log('password.changed', $user);

        return $this->userPayload($user->fresh());
    }

    private function userPayload(User $user): JsonResponse
    {
        return response()->json([
            'user' => new UserResource($user),
            'server_now' => now()->toIso8601String(),
        ]);
    }

    private function locked(int $seconds): JsonResponse
    {
        return response()->json([
            'message' => 'Too many failed attempts. Try again in '.ceil($seconds / 60).' minute(s) or ask an administrator to unlock your account.',
            'locked_until' => now()->addSeconds($seconds)->toIso8601String(),
            'retry_after_seconds' => $seconds,
        ], 423);
    }
}
