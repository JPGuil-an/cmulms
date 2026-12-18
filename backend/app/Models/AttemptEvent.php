<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;

class AttemptEvent extends Model
{
    use StoresUtc;

    public const UPDATED_AT = null;

    protected $fillable = ['attempt_id', 'type', 'occurred_at', 'client_at', 'duration_ms', 'meta', 'client_id'];

    protected function casts(): array
    {
        return ['occurred_at' => 'datetime', 'client_at' => 'datetime', 'meta' => 'array', 'duration_ms' => 'integer'];
    }
}
