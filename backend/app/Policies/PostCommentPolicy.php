<?php

namespace App\Policies;

use App\Models\PostComment;
use App\Models\User;

class PostCommentPolicy
{
    /** Authors may delete their own comments; course teachers may moderate any. */
    public function delete(User $user, PostComment $comment): bool
    {
        return $comment->user_id === $user->id || $user->can('manage', $comment->post->course);
    }
}
