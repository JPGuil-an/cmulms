<?php

namespace Database\Factories;

use App\Models\Section;
use App\Models\Term;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Section>
 */
class SectionFactory extends Factory
{
    public function definition(): array
    {
        return [
            'term_id' => Term::factory(),
            'code' => strtoupper(fake()->unique()->bothify('BSIT-#?')),
            'name' => null,
        ];
    }
}
