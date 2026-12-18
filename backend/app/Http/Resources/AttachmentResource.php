<?php

namespace App\Http\Resources;

use App\Models\PostAttachment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin PostAttachment */
class AttachmentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'name' => $this->original_name,
            // Files are private; they are served by an authorized endpoint, never a public URL.
            'url' => $this->kind === 'link' ? $this->url : "/api/v1/attachments/{$this->id}/download",
            'mime' => $this->mime,
            'size' => $this->size,
        ];
    }
}
