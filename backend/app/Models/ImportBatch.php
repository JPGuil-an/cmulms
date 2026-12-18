<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ImportBatch extends Model
{
    protected $fillable = [
        'type', 'user_id', 'filename', 'stored_path', 'status', 'total_rows', 'success_rows',
        'error_rows', 'error_report_path', 'credentials_path', 'options', 'summary',
    ];

    protected function casts(): array
    {
        return ['options' => 'array', 'summary' => 'array'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
