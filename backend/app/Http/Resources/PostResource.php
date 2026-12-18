<?php

namespace App\Http\Resources;

use App\Models\Post;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Post */
class PostResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $user = $request->user();

        return [
            'id' => $this->id,
            'course_id' => $this->course_id,
            'type' => $this->type,
            'title' => $this->title,
            'body' => $this->body,
            'is_pinned' => $this->is_pinned,
            'comments_enabled' => $this->comments_enabled,
            'publish_at' => $this->publish_at?->toIso8601String(),
            'is_scheduled' => ! $this->isPublished(),
            'author' => $this->whenLoaded('author', fn () => [
                'id' => $this->author->id, 'full_name' => $this->author->full_name, 'role' => $this->author->role->value,
            ]),
            'attachments' => AttachmentResource::collection($this->whenLoaded('attachments')),
            'comments_count' => $this->whenCounted('comments'),
            'activity' => $this->whenLoaded('activity', fn () => $this->activity ? new ActivityResource($this->activity) : null),
            'created_at' => $this->created_at->toIso8601String(),
            'updated_at' => $this->updated_at->toIso8601String(),
            'can' => [
                'update' => $user?->can('update', $this->resource) ?? false,
                'comment' => $user?->can('comment', $this->resource) ?? false,
            ],
        ];
    }
}
