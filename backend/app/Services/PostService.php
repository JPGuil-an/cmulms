<?php

namespace App\Services;

use App\Jobs\NotifyCourseStudents;
use App\Models\Activity;
use App\Models\Course;
use App\Models\Post;
use App\Models\User;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PostService
{
    private const POST_FIELDS = ['type', 'title', 'body', 'is_pinned', 'publish_at', 'comments_enabled'];

    public function create(Course $course, User $author, array $data): Post
    {
        $post = DB::transaction(function () use ($course, $author, $data) {
            $post = $course->posts()->create([
                ...Arr::only($data, self::POST_FIELDS),
                'author_id' => $author->id,
            ]);
            if (! empty($data['to_read'])) {
                $this->syncReading($post, $data);
            }

            return $post;
        });

        $this->publishIfDue($post);

        return $post;
    }

    public function update(Post $post, array $data): Post
    {
        DB::transaction(function () use ($post, $data) {
            $post->update(Arr::only($data, self::POST_FIELDS));

            $toRead = array_key_exists('to_read', $data) ? (bool) $data['to_read'] : $post->activity_id !== null;
            if ($post->type !== 'material') {
                $toRead = false;
            }

            if ($toRead) {
                $this->syncReading($post, $data);
            } elseif ($post->activity_id) {
                $post->activity?->delete();
                $post->update(['activity_id' => null]);
                $post->setRelation('activity', null);
            }
        });

        $this->publishIfDue($post->refresh());

        return $post;
    }

    public function delete(Post $post): void
    {
        DB::transaction(function () use ($post) {
            $post->activity?->delete();
            $post->delete();
        });
    }

    /**
     * Notify students once a post becomes visible. The conditional update makes this safe to
     * call from both the request and the every-minute scheduler sweep without double-sending.
     */
    public function publishIfDue(Post $post): bool
    {
        if ($post->notified_at || ! $post->isPublished()) {
            return false;
        }
        $claimed = Post::whereKey($post->id)->whereNull('notified_at')->update(['notified_at' => now()]);
        if (! $claimed) {
            return false;
        }

        $post->loadMissing('course', 'activity');
        $kind = $post->activity ? 'activity' : $post->type;
        NotifyCourseStudents::dispatch($post->course_id, [
            'kind' => $kind,
            'title' => match ($kind) {
                'announcement' => "New announcement: {$post->title}",
                'activity' => "New reading: {$post->title}",
                default => "New material: {$post->title}",
            },
            'excerpt' => Str::limit(strip_tags((string) $post->body), 140),
            'course_id' => $post->course_id,
            'course_code' => $post->course->code,
            'post_id' => $post->id,
            'activity_id' => $post->activity_id,
            'due_at' => $post->activity?->due_at?->toIso8601String(),
            'url' => "/courses/{$post->course_id}#post-{$post->id}",
        ]);

        return true;
    }

    /** Scheduler sweep: notify for scheduled posts whose publish time has passed. */
    public function publishScheduled(): int
    {
        $n = 0;
        Post::whereNull('notified_at')->published()->with('course')->chunkById(100, function ($posts) use (&$n) {
            foreach ($posts as $post) {
                $n += (int) $this->publishIfDue($post);
            }
        });

        return $n;
    }

    private function syncReading(Post $post, array $data): void
    {
        $activity = $post->activity ?? new Activity(['course_id' => $post->course_id, 'type' => 'reading']);
        $activity->fill([
            'title' => $post->title,
            'visible_at' => $post->publish_at,
            'opens_at' => $post->publish_at,
            'ref_type' => Post::class,
            'ref_id' => $post->id,
        ]);
        if (array_key_exists('due_at', $data)) {
            $due = $data['due_at'] ? Carbon::parse($data['due_at']) : null;
            if (! $activity->due_at || ! $due || ! $activity->due_at->eq($due)) {
                $activity->reminded_at = null; // a moved deadline earns a new reminder
            }
            $activity->due_at = $due;
        }
        if (array_key_exists('points', $data)) {
            $activity->points = $data['points'];
        }
        $activity->save();

        if ($post->activity_id !== $activity->id) {
            $post->update(['activity_id' => $activity->id]);
        }
        $post->setRelation('activity', $activity);
    }
}
