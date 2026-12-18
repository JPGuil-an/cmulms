<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class PostAttachment extends Model
{
    protected $fillable = ['post_id', 'kind', 'disk', 'path', 'url', 'original_name', 'mime', 'size'];

    protected static function booted(): void
    {
        static::deleted(function (PostAttachment $a) {
            if ($a->kind === 'file' && $a->path) {
                Storage::disk($a->disk)->delete($a->path);
            }
        });
    }

    public function post(): BelongsTo
    {
        return $this->belongsTo(Post::class);
    }
}
