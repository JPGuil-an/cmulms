<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class AttendanceRecord extends Model
{
    use StoresUtc;

    public const STATUSES = ['present', 'late', 'absent', 'excused'];

    /** Dashboard progress status that mirrors each attendance status. */
    public const PROGRESS = ['present' => 'done', 'late' => 'late', 'excused' => 'done', 'absent' => 'missed'];

    protected $fillable = ['attendance_session_id', 'user_id', 'status', 'submitted_at', 'photo_disk', 'photo_path',
        'photo_purged_at', 'ip', 'user_agent', 'override_by', 'override_reason', 'overridden_at'];

    protected function casts(): array
    {
        return ['submitted_at' => 'datetime', 'photo_purged_at' => 'datetime', 'overridden_at' => 'datetime'];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(AttendanceSession::class, 'attendance_session_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function overrider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'override_by');
    }

    public function hasPhoto(): bool
    {
        return $this->photo_path !== null;
    }

    public function deletePhoto(): void
    {
        if ($this->photo_path) {
            Storage::disk($this->photo_disk)->delete($this->photo_path);
            $this->forceFill(['photo_path' => null, 'photo_purged_at' => now()])->save();
        }
    }
}
