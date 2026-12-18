<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Course extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = ['code', 'title', 'description', 'term_id', 'teacher_id', 'is_archived'];

    protected function casts(): array
    {
        return ['is_archived' => 'boolean'];
    }

    public function term(): BelongsTo
    {
        return $this->belongsTo(Term::class);
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'teacher_id');
    }

    public function coTeachers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'course_teachers')->withTimestamps();
    }

    public function sections(): BelongsToMany
    {
        return $this->belongsToMany(Section::class, 'course_sections')->withTimestamps();
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(Enrollment::class);
    }

    public function posts(): HasMany
    {
        return $this->hasMany(Post::class);
    }

    public function attendanceSessions(): HasMany
    {
        return $this->hasMany(AttendanceSession::class);
    }

    public function pools(): HasMany
    {
        return $this->hasMany(QuestionPool::class);
    }

    public function quizzes(): HasMany
    {
        return $this->hasMany(Quiz::class);
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(Assignment::class);
    }

    public function gradeCategories(): HasMany
    {
        return $this->hasMany(GradeCategory::class)->orderBy('position')->orderBy('id');
    }

    public function activities(): HasMany
    {
        return $this->hasMany(Activity::class);
    }

    /** Students with an active enrollment (query builder on users). */
    public function activeStudents(): Builder
    {
        return User::query()->where('role', 'student')->where('is_active', true)
            ->whereIn('id', $this->enrollments()->where('status', 'active')->select('user_id'));
    }

    public function isTaughtBy(User $user): bool
    {
        return $this->teacher_id === $user->id
            || $this->coTeachers()->whereKey($user->id)->exists();
    }

    public function hasActiveStudent(User $user): bool
    {
        return $this->enrollments()->where('user_id', $user->id)->where('status', 'active')->exists();
    }

    /** Courses a user may see in their course list. */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->isAdmin()) {
            return $query;
        }
        if ($user->isTeacher()) {
            return $query->where(fn ($q) => $q->where('teacher_id', $user->id)
                ->orWhereHas('coTeachers', fn ($t) => $t->whereKey($user->id)));
        }

        return $query->whereHas('enrollments', fn ($e) => $e->where('user_id', $user->id)->where('status', 'active'));
    }
}
