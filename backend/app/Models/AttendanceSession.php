<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class AttendanceSession extends Model
{
    use HasFactory, SoftDeletes, StoresUtc;

    protected $fillable = ['course_id', 'created_by', 'activity_id', 'title', 'opens_at', 'closes_at', 'late_after',
        'requires_code', 'code_secret', 'code_rotates_minutes', 'finalized_at'];

    protected $hidden = ['code_secret'];

    protected function casts(): array
    {
        return [
            'opens_at' => 'datetime', 'closes_at' => 'datetime', 'late_after' => 'datetime',
            'finalized_at' => 'datetime', 'requires_code' => 'boolean',
            'code_rotates_minutes' => 'integer', 'code_secret' => 'encrypted',
        ];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function activity(): BelongsTo
    {
        return $this->belongsTo(Activity::class);
    }

    public function records(): HasMany
    {
        return $this->hasMany(AttendanceRecord::class);
    }

    public function myRecord(): HasOne
    {
        return $this->hasOne(AttendanceRecord::class)->where('user_id', auth()->id() ?? 0);
    }

    /** upcoming | open | closed, by the server clock. */
    public function state(): string
    {
        $now = now();

        return match (true) {
            $now->lt($this->opens_at) => 'upcoming',
            $now->lt($this->closes_at) => 'open',
            default => 'closed',
        };
    }

    public function isOpen(): bool
    {
        return $this->state() === 'open';
    }

    /** Status for a self check-in at server time $at. */
    public function statusAt(\DateTimeInterface $at): string
    {
        return $this->late_after && $at > $this->late_after ? 'late' : 'present';
    }
}
