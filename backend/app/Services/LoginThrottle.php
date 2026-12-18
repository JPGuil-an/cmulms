<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Login lockout: 3 consecutive failures per id_number|ip lock for 15 minutes.
 * On lockout the account's locked_until is also set so the lock is visible to admins
 * and applies from every IP; an admin unlock clears both.
 */
class LoginThrottle
{
    public function key(string $idNumber, string $ip): string
    {
        return 'login:'.mb_strtolower(trim($idNumber)).'|'.$ip;
    }

    public function maxAttempts(): int
    {
        return config('lms.login.max_attempts');
    }

    public function decaySeconds(): int
    {
        return config('lms.login.lockout_minutes') * 60;
    }

    /** Seconds until the lock lifts, or 0 if not locked. */
    public function lockedFor(string $idNumber, string $ip, ?User $user): int
    {
        if ($user?->isLocked()) {
            return max(1, now()->diffInSeconds($user->locked_until, false));
        }
        $key = $this->key($idNumber, $ip);

        return RateLimiter::tooManyAttempts($key, $this->maxAttempts()) ? RateLimiter::availableIn($key) : 0;
    }

    /**
     * Register a failure. Returns [attemptsRemaining, lockedSeconds].
     */
    public function fail(string $idNumber, string $ip, ?User $user): array
    {
        $key = $this->key($idNumber, $ip);
        RateLimiter::hit($key, $this->decaySeconds());
        $this->rememberKey($idNumber, $key);

        $attempts = RateLimiter::attempts($key);
        $remaining = max(0, $this->maxAttempts() - $attempts);

        if ($remaining === 0) {
            if ($user) {
                $user->forceFill(['locked_until' => now()->addSeconds($this->decaySeconds())])->save();
            }

            return [0, RateLimiter::availableIn($key)];
        }

        return [$remaining, 0];
    }

    public function clear(string $idNumber, string $ip): void
    {
        RateLimiter::clear($this->key($idNumber, $ip));
    }

    /** Admin unlock: clear the account lock and every limiter key seen for this ID. */
    public function unlock(User $user): void
    {
        $user->forceFill(['locked_until' => null])->save();
        $listKey = $this->listKey($user->id_number);
        foreach (Cache::get($listKey, []) as $key) {
            RateLimiter::clear($key);
        }
        Cache::forget($listKey);
    }

    private function listKey(string $idNumber): string
    {
        return 'login-keys:'.mb_strtolower(trim($idNumber));
    }

    private function rememberKey(string $idNumber, string $key): void
    {
        $listKey = $this->listKey($idNumber);
        $keys = Cache::get($listKey, []);
        if (! in_array($key, $keys, true)) {
            $keys[] = $key;
            Cache::put($listKey, array_slice($keys, -50), now()->addSeconds($this->decaySeconds() * 2));
        }
    }
}
