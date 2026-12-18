<?php

namespace App\Models;

use App\Models\Concerns\StoresUtc;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Post extends Model
{
    use HasFactory, SoftDeletes, StoresUtc;

    protected $fillable = ['course_id', 'author_id', 'type', 'title', 'body', 'is_pinned', 'publish_at',
        'comments_enabled', 'activity_id', 'notified_at'];

    protected function casts(): array
    {
        return [
            'is_pinned' => 'boolean', 'comments_enabled' => 'boolean',
            'publish_at' => 'datetime', 'notified_at' => 'datetime',
        ];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }

    public function activity(): BelongsTo
    {
        return $this->belongsTo(Activity::class);
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(PostAttachment::class);
    }

    public function comments(): HasMany
    {
        return $this->hasMany(PostComment::class);
    }

    public function isPublished(): bool
    {
        return $this->publish_at === null || $this->publish_at->lte(now());
    }

    public function scopePublished(Builder $q): Builder
    {
        return $q->where(fn ($w) => $w->whereNull('publish_at')->orWhere('publish_at', '<=', now()));
    }
}
