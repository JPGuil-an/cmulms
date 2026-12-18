<?php

namespace App\Http\Resources;

use App\Models\PostComment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin PostComment */
class CommentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'body' => $this->body,
            'user' => ['id' => $this->user->id, 'full_name' => $this->user->full_name, 'role' => $this->user->role->value],
            'created_at' => $this->created_at->toIso8601String(),
            'can' => ['delete' => $request->user()?->can('delete', $this->resource) ?? false],
        ];
    }
}
