<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreCommentRequest;
use App\Http\Resources\CommentResource;
use App\Models\Post;
use App\Models\PostComment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class CommentController extends Controller
{
    public function index(Request $request, Post $post): AnonymousResourceCollection
    {
        $this->authorize('view', $post);

        return CommentResource::collection($post->comments()->with('user')->oldest()->oldest('id')
            ->paginate(min(100, $request->integer('per_page', 50))));
    }

    public function store(StoreCommentRequest $request, Post $post): CommentResource
    {
        $comment = $post->comments()->create(['user_id' => $request->user()->id, 'body' => $request->string('body')->trim()]);

        return new CommentResource($comment->load('user', 'post.course'));
    }

    public function destroy(PostComment $comment)
    {
        $this->authorize('delete', $comment);
        $comment->delete();

        return response()->noContent();
    }
}
