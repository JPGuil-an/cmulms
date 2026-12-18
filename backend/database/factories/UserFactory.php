<?php

namespace Database\Factories;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Facades\Hash;

/**
 * @extends Factory<User>
 */
class UserFactory extends Factory
{
    protected static ?string $password;

    public function definition(): array
    {
        $first = fake()->firstName();
        $last = fake()->lastName();

        return [
            'id_number' => (string) fake()->unique()->numerify('U-#######'), // never collides with 2026-xxxxx IDs in import tests
            'first_name' => $first,
            'last_name' => $last,
            'full_name' => "$first $last",
            'email' => fake()->unique()->safeEmail(),
            'password' => static::$password ??= Hash::make('password123'),
            'role' => Role::Student,
            'must_change_password' => false,
            'privacy_ack_version' => config('privacy.version'),
            'privacy_ack_at' => now(),
            'is_active' => true,
        ];
    }

    public function mustChangePassword(): static
    {
        return $this->state(fn () => ['must_change_password' => true]);
    }
}
