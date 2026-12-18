<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StorePostRequest;
use App\Http\Requests\UpdatePostRequest;
use App\Http\Resources\PostResource;
use App\Models\Course;
use App\Models\Post;
use App\Services\AuditLogger;
use App\Services\PostService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PostController extends Controller
{
    public function __construct(private PostService $posts) {}

    /** Stream: pinned first, then newest. Students only see published posts. */
    public function index(Request $request, Course $course): AnonymousResourceCollection
    {
        $this->authorize('view', $course);
        $user = $request->user();

        $posts = $course->posts()
            ->unless($user->can('manage', $course), fn ($q) => $q->published())
            ->when($request->filled('type'), fn ($q) => $q->where('type', $request->string('type')))
            ->with(['author', 'attachments', 'activity.progress' => fn ($q) => $q->where('user_id', $user->id)])
            ->withCount('comments')
            ->orderByDesc('is_pinned')
            ->orderByRaw('coalesce(publish_at, created_at) desc')
            ->orderByDesc('id')
            ->paginate(min(50, $request->integer('per_page', 20)));

        return PostResource::collection($posts);
    }

    public function store(StorePostRequest $request, Course $course): PostResource
    {
        $post = $this->posts->create($course, $request->user(), $request->validated());
        AuditLogger::log('post.created', $post, ['type' => $post->type, 'scheduled' => ! $post->isPublished()]);

        return $this->show($request, $post);
    }

    public function show(Request $request, Post $post): PostResource
    {
        $this->authorize('view', $post);

        return new PostResource($post->load(['author', 'attachments',
            'activity.progress' => fn ($q) => $q->where('user_id', $request->user()->id)])->loadCount('comments'));
    }

    public function update(UpdatePostRequest $request, Post $post): PostResource
    {
        $this->posts->update($post, $request->validated());
        AuditLogger::log('post.updated', $post, ['fields' => array_keys($request->validated())]);

        return $this->show($request, $post);
    }

    public function destroy(Post $post)
    {
        $this->authorize('delete', $post);
        $this->posts->delete($post);
        AuditLogger::log('post.deleted', $post);

        return response()->noContent();
    }
}
