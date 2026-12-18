<?php

namespace App\Services;

/**
 * Splits Filipino-style full names into first and last name.
 * Accepts "Juan Dela Cruz", "Dela Cruz, Juan", "Maria Clara de los Santos", "Juan Dela Cruz Jr.".
 */
class NameParser
{
    private const PARTICLES = ['de', 'del', 'dela', 'della', 'delos', 'de los', 'de la', 'san', 'santa', 'sta.', 'sto.', 'santo', 'van', 'von', 'da', 'di', 'du', 'la', 'le', 'los', 'mac', 'mc', 'st.'];

    private const SUFFIXES = ['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv', 'v'];

    /** @return array{first_name:string,last_name:string,full_name:string} */
    public static function parse(string $raw): array
    {
        $name = trim(preg_replace('/\s+/u', ' ', $raw) ?? '');
        if ($name === '') {
            throw new \InvalidArgumentException('Name is blank.');
        }

        if (str_contains($name, ',')) {
            [$last, $first] = array_map('trim', explode(',', $name, 2));
            // "Dela Cruz, Jr., Juan" style: move a suffix that landed in the first part.
            if (str_contains($first, ',')) {
                [$maybeSuffix, $rest] = array_map('trim', explode(',', $first, 2));
                if (in_array(mb_strtolower($maybeSuffix), self::SUFFIXES, true)) {
                    $last .= ' '.$maybeSuffix;
                    $first = $rest;
                }
            }
            if ($first === '' || $last === '') {
                throw new \InvalidArgumentException('Name must have both a last name and a first name.');
            }

            return self::result($first, $last);
        }

        $tokens = explode(' ', $name);
        if (count($tokens) < 2) {
            throw new \InvalidArgumentException('Name must have both a first name and a last name.');
        }

        $suffix = '';
        if (count($tokens) > 2 && in_array(mb_strtolower(end($tokens)), self::SUFFIXES, true)) {
            $suffix = ' '.array_pop($tokens);
        }

        // Last name starts at the first particle after the first token, else it is the last token.
        $lastStart = count($tokens) - 1;
        for ($i = 1; $i < count($tokens) - 1; $i++) {
            if (in_array(mb_strtolower($tokens[$i]), self::PARTICLES, true)) {
                $lastStart = $i;
                break;
            }
        }

        $first = implode(' ', array_slice($tokens, 0, $lastStart));
        $last = implode(' ', array_slice($tokens, $lastStart)).$suffix;

        return self::result($first, $last);
    }

    private static function result(string $first, string $last): array
    {
        return ['first_name' => $first, 'last_name' => $last, 'full_name' => $first.' '.$last];
    }
}
