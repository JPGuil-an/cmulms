<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Section extends Model
{
    use HasFactory;

    protected $fillable = ['term_id', 'code', 'name'];

    public function term(): BelongsTo
    {
        return $this->belongsTo(Term::class);
    }

    public function students(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'section_students')->withTimestamps();
    }
}
