<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreAttachmentRequest;
use App\Http\Resources\AttachmentResource;
use App\Models\Post;
use App\Models\PostAttachment;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AttachmentController extends Controller
{
    public function store(StoreAttachmentRequest $request, Post $post): AttachmentResource
    {
        if ($file = $request->file('file')) {
            $disk = config('lms.attachments.disk');
            // Random stored name; the original name is only used for display and download.
            $path = $file->store("posts/{$post->id}", $disk);
            $attachment = $post->attachments()->create([
                'kind' => 'file',
                'disk' => $disk,
                'path' => $path,
                'original_name' => mb_substr($request->input('name') ?: $file->getClientOriginalName(), 0, 255),
                'mime' => $file->getMimeType(),
                'size' => $file->getSize(),
            ]);
        } else {
            $url = $request->input('url');
            $attachment = $post->attachments()->create([
                'kind' => 'link',
                'url' => $url,
                'original_name' => $request->input('name') ?: mb_substr($url, 0, 255),
            ]);
        }

        return new AttachmentResource($attachment);
    }

    public function download(PostAttachment $attachment): StreamedResponse
    {
        $this->authorize('view', $attachment->post);
        abort_unless($attachment->kind === 'file', 404);
        abort_unless(Storage::disk($attachment->disk)->exists($attachment->path), 404, 'File is missing.');

        return Storage::disk($attachment->disk)->download($attachment->path, $attachment->original_name, [
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function destroy(PostAttachment $attachment)
    {
        $this->authorize('update', $attachment->post);
        $attachment->delete();

        return response()->noContent();
    }
}
