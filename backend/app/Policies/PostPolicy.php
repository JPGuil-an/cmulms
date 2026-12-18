<?php

namespace App\Policies;

use App\Models\Post;
use App\Models\User;

class PostPolicy
{
    /** Course teachers (and admins) see scheduled posts; students only see published ones. */
    public function view(User $user, Post $post): bool
    {
        if ($user->can('manage', $post->course)) {
            return true;
        }

        return $user->can('view', $post->course) && $post->isPublished();
    }

    public function update(User $user, Post $post): bool
    {
        return $user->can('manage', $post->course);
    }

    public function delete(User $user, Post $post): bool
    {
        return $user->can('manage', $post->course);
    }

    public function comment(User $user, Post $post): bool
    {
        return $post->comments_enabled && $this->view($user, $post);
    }
}
