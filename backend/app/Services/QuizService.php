<?php

namespace App\Services;

use App\Jobs\NotifyCourseStudents;
use App\Models\Activity;
use App\Models\Course;
use App\Models\Question;
use App\Models\QuestionPool;
use App\Models\Quiz;
use App\Models\User;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class QuizService
{
    public const FIELDS = ['title', 'instructions', 'opens_at', 'closes_at', 'time_limit_minutes', 'max_attempts',
        'scoring_method', 'shuffle_questions', 'shuffle_options', 'camera_required', 'fullscreen_required',
        'desktop_only', 'violation_policy', 'violation_threshold', 'review_settings', 'grade_category_id'];

    public function create(Course $course, User $teacher, array $data): Quiz
    {
        $quiz = DB::transaction(function () use ($course, $teacher, $data) {
            $quiz = $course->quizzes()->create([
                ...Arr::only($data, self::FIELDS),
                'created_by' => $teacher->id,
                'disclosure_version' => config('disclosure.version'),
            ]);
            if (isset($data['rules'])) {
                $this->writeRules($quiz, $data['rules']);
            }

            return $quiz;
        });

        AuditLogger::log('quiz.created', $quiz, ['course_id' => $course->id]);
        if (! empty($data['is_published'])) {
            $this->publish($quiz);
        }

        return $quiz->refresh();
    }

    public function update(Quiz $quiz, array $data): Quiz
    {
        DB::transaction(function () use ($quiz, $data) {
            $quiz->fill([...Arr::only($data, self::FIELDS), 'disclosure_version' => config('disclosure.version')]);
            if ($quiz->violation_policy !== 'auto_submit') {
                $quiz->violation_threshold = null;
            }
            $quiz->save();
            if (array_key_exists('rules', $data)) {
                $this->setRules($quiz, $data['rules']);
            }
            if ($quiz->is_published) {
                $this->syncActivity($quiz);
            }
        });
        AuditLogger::log('quiz.updated', $quiz, ['fields' => array_keys(Arr::only($data, [...self::FIELDS, 'rules']))]);

        if (array_key_exists('is_published', $data)) {
            $data['is_published'] ? $this->publish($quiz) : $this->unpublish($quiz);
        }

        return $quiz->refresh();
    }

    public function delete(Quiz $quiz): void
    {
        DB::transaction(function () use ($quiz) {
            $quiz->activity?->delete();
            $quiz->delete();
        });
        AuditLogger::log('quiz.deleted', $quiz, ['attempts' => $quiz->attempts()->count()]);
    }

    /** Replace the pool rules. Refused once anyone has started, so every attempt drew from the same rules. */
    public function setRules(Quiz $quiz, array $rules): void
    {
        if ($quiz->attempts()->exists()) {
            throw ValidationException::withMessages(['rules' => 'Students have already started this quiz, so its question rules cannot change.']);
        }
        $this->writeRules($quiz, $rules);
        if ($quiz->is_published) {
            $this->assertPublishable($quiz);
        }
    }

    public function publish(Quiz $quiz): void
    {
        $this->assertPublishable($quiz);
        $first = $quiz->published_at === null;
        $quiz->forceFill(['is_published' => true, 'published_at' => $quiz->published_at ?? now(),
            'disclosure_version' => config('disclosure.version')])->save();
        $this->syncActivity($quiz);
        AuditLogger::log('quiz.published', $quiz);

        if ($first) {
            $quiz->loadMissing('course');
            NotifyCourseStudents::dispatch($quiz->course_id, [
                'kind' => 'activity',
                'title' => "New quiz: {$quiz->title}",
                'excerpt' => $this->summary($quiz),
                'course_id' => $quiz->course_id,
                'course_code' => $quiz->course->code,
                'activity_id' => $quiz->activity_id,
                'due_at' => $quiz->closes_at?->toIso8601String(),
                'url' => "/courses/{$quiz->course_id}/quizzes/{$quiz->id}",
            ]);
        }
    }

    public function unpublish(Quiz $quiz): void
    {
        if ($quiz->attempts()->exists()) {
            throw ValidationException::withMessages(['is_published' => 'Students have already started this quiz, so it cannot be unpublished. Change its closing time instead.']);
        }
        DB::transaction(function () use ($quiz) {
            $quiz->activity?->delete();
            $quiz->forceFill(['is_published' => false, 'activity_id' => null])->save();
        });
        AuditLogger::log('quiz.unpublished', $quiz);
    }

    public function assertPublishable(Quiz $quiz): void
    {
        $rules = $quiz->rules()->get();
        if ($rules->isEmpty()) {
            throw ValidationException::withMessages(['rules' => 'Add at least one question pool before publishing.']);
        }
        $errors = [];
        foreach ($rules as $r) {
            $available = Question::where('pool_id', $r->pool_id)->count();
            if ($available < $r->pick_count) {
                $name = QuestionPool::withTrashed()->whereKey($r->pool_id)->value('name');
                $errors[] = "Pool \"{$name}\" has {$available} question(s); the quiz picks {$r->pick_count}.";
            }
        }
        if ($errors) {
            throw ValidationException::withMessages(['rules' => $errors]);
        }
    }

    private function writeRules(Quiz $quiz, array $rules): void
    {
        $poolIds = array_column($rules, 'pool_id');
        $valid = QuestionPool::where('course_id', $quiz->course_id)->whereIn('id', $poolIds)->count();
        if ($valid !== count(array_unique($poolIds)) || count($poolIds) !== count(array_unique($poolIds))) {
            throw ValidationException::withMessages(['rules' => 'Each pool must belong to this course and appear only once.']);
        }
        $quiz->rules()->delete();
        foreach (array_values($rules) as $i => $r) {
            $quiz->rules()->create([
                'pool_id' => $r['pool_id'], 'pick_count' => $r['pick_count'],
                'points_override' => $r['points_override'] ?? null, 'position' => $i,
            ]);
        }
    }

    private function syncActivity(Quiz $quiz): void
    {
        $activity = $quiz->activity ?? new Activity(['course_id' => $quiz->course_id, 'type' => 'quiz']);
        if ($activity->exists && (string) $activity->due_at !== (string) $quiz->closes_at) {
            $activity->reminded_at = null;
        }
        $activity->fill([
            'title' => $quiz->title,
            'visible_at' => null,
            'opens_at' => $quiz->opens_at,
            'due_at' => $quiz->closes_at,
            'time_limit_minutes' => $quiz->time_limit_minutes,
            'points' => $quiz->totalPoints(),
            'ref_type' => Quiz::class,
            'ref_id' => $quiz->id,
        ])->save();
        if ($quiz->activity_id !== $activity->id) {
            $quiz->forceFill(['activity_id' => $activity->id])->save();
        }
        $quiz->setRelation('activity', $activity);
    }

    private function summary(Quiz $q): string
    {
        $parts = [];
        if ($q->time_limit_minutes) {
            $parts[] = "{$q->time_limit_minutes} minutes";
        }
        $parts[] = $q->max_attempts === 1 ? '1 attempt' : "{$q->max_attempts} attempts";
        if ($q->closes_at) {
            $parts[] = 'closes '.$q->closes_at->timezone(config('lms.timezone'))->format('M j, g:i A');
        }

        return ucfirst(implode(' · ', $parts)).'.';
    }
}
