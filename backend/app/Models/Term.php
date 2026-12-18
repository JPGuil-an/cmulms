<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Term extends Model
{
    use HasFactory;

    protected $fillable = ['name', 'school_year', 'semester', 'starts_on', 'ends_on', 'is_current'];

    protected function casts(): array
    {
        return ['starts_on' => 'date', 'ends_on' => 'date', 'is_current' => 'boolean'];
    }

    public static function current(): ?self
    {
        return static::where('is_current', true)->latest('id')->first();
    }

    public function sections(): HasMany
    {
        return $this->hasMany(Section::class);
    }

    public function courses(): HasMany
    {
        return $this->hasMany(Course::class);
    }
}
