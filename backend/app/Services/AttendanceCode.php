<?php

namespace App\Services;

use App\Models\AttendanceSession;
use Illuminate\Support\Carbon;

/**
 * Derives the 6-character access code from the session's encrypted secret, so the code itself
 * is never stored. A rotating code changes every N minutes, counted from opens_at; the code of the
 * previous window is still accepted so a student typing during a rotation is not rejected.
 */
class AttendanceCode
{
    // No 0/O, 1/I/L: easy to read off a projector.
    private const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

    public const LENGTH = 6;

    public static function newSecret(): string
    {
        return bin2hex(random_bytes(32));
    }

    /** @return array{code: string, expires_at: ?Carbon} */
    public function current(AttendanceSession $s, ?Carbon $at = null): array
    {
        $window = $this->window($s, $at ?? now());

        return [
            'code' => $this->codeFor($s, $window),
            'expires_at' => $s->code_rotates_minutes
                ? $s->opens_at->copy()->addMinutes(($window + 1) * $s->code_rotates_minutes)
                : null,
        ];
    }

    public function matches(AttendanceSession $s, string $input, ?Carbon $at = null): bool
    {
        if (! $s->requires_code || ! $s->code_secret) {
            return true;
        }
        $input = strtoupper(preg_replace('/\s+/', '', $input));
        $window = $this->window($s, $at ?? now());
        $ok = hash_equals($this->codeFor($s, $window), $input);
        if (! $ok && $window > 0) {
            $ok = hash_equals($this->codeFor($s, $window - 1), $input);
        }

        return $ok;
    }

    private function window(AttendanceSession $s, Carbon $at): int
    {
        if (! $s->code_rotates_minutes) {
            return 0;
        }
        $elapsed = max(0, $s->opens_at->diffInSeconds($at, false));

        return intdiv((int) $elapsed, $s->code_rotates_minutes * 60);
    }

    private function codeFor(AttendanceSession $s, int $window): string
    {
        $bytes = hash_hmac('sha256', "{$s->id}:{$window}", $s->code_secret, true);
        $n = strlen(self::ALPHABET);
        $code = '';
        for ($i = 0; $i < self::LENGTH; $i++) {
            $code .= self::ALPHABET[ord($bytes[$i]) % $n];
        }

        return $code;
    }
}
