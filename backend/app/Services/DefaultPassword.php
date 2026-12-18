<?php

namespace App\Services;

class DefaultPassword
{
    public static function for(string $idNumber): string
    {
        if (config('lms.default_password_mode') === 'pattern') {
            return 'CMU'.substr(preg_replace('/\D/', '', $idNumber) ?: $idNumber, -4).'!';
        }

        // Avoid look-alike characters; students type this once.
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
        $out = '';
        for ($i = 0; $i < 10; $i++) {
            $out .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }

        return $out;
    }
}
