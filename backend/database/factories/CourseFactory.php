<?php

namespace Database\Factories;

use App\Enums\Role;
use App\Models\Course;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Course>
 */
class CourseFactory extends Factory
{
    public function definition(): array
    {
        return [
            'code' => strtoupper(fake()->unique()->bothify('IT ###')),
            'title' => fake()->sentence(3),
            'description' => null,
            'term_id' => null,
            'teacher_id' => User::factory()->state(['role' => Role::Teacher]),
            'is_archived' => false,
        ];
    }
}
