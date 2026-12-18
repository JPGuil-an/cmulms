<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;

/** Short-lived, single-use permission to submit one check-in photo. Only the SHA-256 hash is stored. */
class AttendanceCaptureToken extends Model
{
    use StoresUtc;

    public const UPDATED_AT = null;

    protected $fillable = ['attendance_session_id', 'user_id', 'token_hash', 'expires_at', 'used_at'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'used_at' => 'datetime'];
    }
}
