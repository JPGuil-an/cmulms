<?php

namespace Database\Factories;

use App\Models\Term;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Term>
 */
class TermFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => '1st Semester 2026-2027',
            'school_year' => '2026-2027',
            'semester' => '1st',
            'starts_on' => '2026-08-10',
            'ends_on' => '2026-12-20',
            'is_current' => true,
        ];
    }
}
