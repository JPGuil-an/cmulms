<?php

use App\Services\NameParser;

it('parses names', function (string $raw, string $first, string $last) {
    $r = NameParser::parse($raw);
    expect($r['first_name'])->toBe($first)->and($r['last_name'])->toBe($last)
        ->and($r['full_name'])->toBe("$first $last");
})->with([
    ['Juan Dela Cruz', 'Juan', 'Dela Cruz'],
    ['Dela Cruz, Juan', 'Juan', 'Dela Cruz'],
    ['  dela  cruz ,  Juan P. ', 'Juan P.', 'dela cruz'],
    ['Maria Clara de los Santos', 'Maria Clara', 'de los Santos'],
    ['Jose Rizal', 'Jose', 'Rizal'],
    ['Ana Marie Reyes', 'Ana Marie', 'Reyes'],
    ['Juan Dela Cruz Jr.', 'Juan', 'Dela Cruz Jr.'],
    ['Dela Cruz, Jr., Juan', 'Juan', 'Dela Cruz Jr.'],
    ['Pedro San Juan', 'Pedro', 'San Juan'],
    ['Ñiño Peñaflor', 'Ñiño', 'Peñaflor'],
]);

it('rejects incomplete names', function (string $raw) {
    NameParser::parse($raw);
})->throws(InvalidArgumentException::class)->with(['', 'Madonna', 'Cruz,', ', Juan']);
