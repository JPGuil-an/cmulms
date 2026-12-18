<?php

namespace App\Services;

use App\Jobs\NotifyCourseStudents;
use App\Models\Activity;
use App\Models\ActivityProgress;
use App\Models\Assignment;
use App\Models\Course;
use App\Models\Submission;
use App\Models\User;
use App\Notifications\CourseNotification;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/**
 * Assignments and submissions. The server stamps the submission time and decides lateness and
 * the late penalty; the teacher's mark is stored before the penalty and the final score after it.
 */
class AssignmentService
{
    public const FIELDS = ['title', 'instructions', 'due_at', 'late_policy', 'max_points', 'allow_resubmit', 'max_files', 'grade_category_id'];

    public function create(Course $course, User $teacher, array $data): Assignment
    {
        return DB::transaction(function () use ($course, $teacher, $data) {
            $a = $course->assignments()->create([...Arr::only($data, self::FIELDS), 'created_by' => $teacher->id]);
            AuditLogger::log('assignment.created', $a);
            if (! empty($data['is_published'])) {
                $this->publish($a);
            }

            return $a;
        });
    }

    public function update(Assignment $a, array $data): Assignment
    {
        return DB::transaction(function () use ($a, $data) {
            $a->fill(Arr::only($data, self::FIELDS))->save();
            if (array_key_exists('is_published', $data) && (bool) $data['is_published'] !== $a->is_published) {
                $data['is_published'] ? $this->publish($a) : $this->unpublish($a);
            } elseif ($a->is_published) {
                $this->syncActivity($a);
            }
            AuditLogger::log('assignment.updated', $a, ['changed' => array_keys(Arr::only($data, self::FIELDS))]);

            return $a->refresh();
        });
    }

    public function delete(Assignment $a): void
    {
        if ($a->submissions()->exists()) {
            throw ValidationException::withMessages(['assignment' => 'Students have submitted work or been graded, so this assignment cannot be deleted.']);
        }
        DB::transaction(function () use ($a) {
            $a->activity?->delete();
            $a->delete();
        });
        AuditLogger::log('assignment.deleted', $a);
    }

    public function publish(Assignment $a): void
    {
        $first = $a->published_at === null;
        $a->forceFill(['is_published' => true, 'published_at' => $a->published_at ?? now()])->save();
        $this->syncActivity($a);
        if ($first) {
            $a->loadMissing('course');
            NotifyCourseStudents::dispatch($a->course_id, [
                'kind' => 'activity', 'title' => "New assignment: {$a->title}",
                'excerpt' => mb_substr((string) $a->instructions, 0, 140),
                'course_id' => $a->course_id, 'course_code' => $a->course->code, 'activity_id' => $a->activity_id,
                'due_at' => $a->due_at?->toIso8601String(), 'url' => "/courses/{$a->course_id}/assignments/{$a->id}",
            ]);
        }
    }

    public function unpublish(Assignment $a): void
    {
        if ($a->submissions()->exists()) {
            throw ValidationException::withMessages(['is_published' => 'Students have already submitted, so this assignment cannot be unpublished.']);
        }
        $a->activity?->delete();
        $a->forceFill(['is_published' => false, 'activity_id' => null])->save();
    }

    /**
     * Submit or resubmit. Files replace the earlier ones. Lateness is decided by the server clock
     * at the moment of this submission.
     *
     * @param  UploadedFile[]  $files
     */
    public function submit(Assignment $a, User $student, array $files, ?string $text): Submission
    {
        $now = now();
        if (! $a->acceptsSubmissionsAt($now)) {
            throw ValidationException::withMessages(['files' => 'Submissions for this assignment are closed.']);
        }
        if (! $files && ! trim((string) $text)) {
            throw ValidationException::withMessages(['files' => 'Attach at least one file or write your answer.']);
        }
        if (count($files) > $a->max_files) {
            throw ValidationException::withMessages(['files' => "You can attach up to {$a->max_files} files."]);
        }

        $disk = config('lms.assignments.disk');
        $stored = [];

        try {
            return DB::transaction(function () use ($a, $student, $files, $text, $now, $disk, &$stored) {
                $sub = Submission::where('assignment_id', $a->id)->where('user_id', $student->id)->lockForUpdate()->first();
                if ($sub?->isGraded()) {
                    throw ValidationException::withMessages(['files' => 'This assignment has already been graded. Ask your teacher if you need to resubmit.']);
                }
                if ($sub?->submitted_at && ! $a->allow_resubmit) {
                    throw ValidationException::withMessages(['files' => 'This assignment does not allow resubmission.']);
                }
                $old = $sub ? $sub->files()->get() : collect();

                $days = $a->lateDays($now);
                $sub ??= new Submission(['assignment_id' => $a->id, 'user_id' => $student->id]);
                $sub->fill([
                    'submitted_at' => $now, 'is_late' => $days > 0, 'late_days' => $days,
                    'penalty_percent' => $a->penaltyFor($days), 'text' => $text !== null ? trim($text) ?: null : null,
                    'version' => ($sub->version ?? 0) + 1,
                ])->save();

                foreach ($files as $f) {
                    $path = $f->store("submissions/{$a->id}/{$student->id}", $disk);
                    $stored[] = $path;
                    $sub->files()->create(['disk' => $disk, 'path' => $path,
                        'original_name' => mb_substr($f->getClientOriginalName(), 0, 255), 'mime' => $f->getMimeType(), 'size' => $f->getSize()]);
                }
                foreach ($old as $file) {
                    $file->delete();
                    DB::afterCommit(fn () => Storage::disk($file->disk)->delete($file->path));
                }

                $this->progress($a, $student->id, $days > 0 ? 'late' : 'done', $now);
                AuditLogger::log('submission.submitted', $sub, ['assignment_id' => $a->id, 'version' => $sub->version, 'late_days' => $days, 'files' => count($files)]);

                return $sub->load('files');
            });
        } catch (\Throwable $e) {
            foreach ($stored as $path) {
                Storage::disk($disk)->delete($path); // nothing half-saved
            }
            throw $e;
        }
    }

    /**
     * Grade a student (with or without an online submission). The late penalty is applied to the
     * mark unless the teacher overrides the percentage. Every change is audited.
     */
    public function grade(Assignment $a, User $student, User $teacher, array $data): Submission
    {
        $sub = Submission::firstOrNew(['assignment_id' => $a->id, 'user_id' => $student->id]);
        $before = $sub->exists ? Arr::only($sub->toArray(), ['score', 'final_score', 'penalty_percent', 'feedback']) : null;
        if (array_key_exists('penalty_percent', $data) && $data['penalty_percent'] !== null) {
            $sub->penalty_percent = $data['penalty_percent'];
        }
        $score = (float) $data['score'];
        $sub->fill([
            'score' => $score,
            'final_score' => round($score * (1 - (float) $sub->penalty_percent / 100), 2),
            'feedback' => $data['feedback'] ?? $sub->feedback,
            'graded_at' => now(), 'graded_by' => $teacher->id,
        ])->save();

        AuditLogger::log('grade.changed', $sub, ['assignment_id' => $a->id, 'student_id' => $student->id, 'before' => $before,
            'after' => Arr::only($sub->toArray(), ['score', 'final_score', 'penalty_percent', 'feedback'])]);

        $a->loadMissing('course');
        $student->notify(new CourseNotification([
            'kind' => 'grade', 'title' => "Graded: {$a->title}",
            'excerpt' => "{$sub->final_score} / {$a->max_points}", 'course_id' => $a->course_id, 'course_code' => $a->course->code,
            'url' => "/courses/{$a->course_id}/assignments/{$a->id}",
        ]));

        return $sub;
    }

    private function syncActivity(Assignment $a): void
    {
        $activity = $a->activity ?? new Activity(['course_id' => $a->course_id, 'type' => 'assignment']);
        if ($activity->exists && (string) $activity->due_at !== (string) $a->due_at) {
            $activity->reminded_at = null;
        }
        $activity->fill(['title' => $a->title, 'visible_at' => null, 'due_at' => $a->due_at, 'points' => $a->max_points,
            'ref_type' => Assignment::class, 'ref_id' => $a->id])->save();
        if ($a->activity_id !== $activity->id) {
            $a->forceFill(['activity_id' => $activity->id])->save();
        }
        $a->setRelation('activity', $activity);
    }

    private function progress(Assignment $a, int $userId, string $status, $at): void
    {
        if (! $a->activity_id) {
            return;
        }
        $p = ActivityProgress::firstOrNew(['activity_id' => $a->activity_id, 'user_id' => $userId]);
        $p->fill(['status' => $status, 'completed_at' => $at]);
        $p->started_at ??= $at;
        $p->save();
    }
}
