<?php

namespace App\Http\Resources;

use App\Models\Section;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Section */
class SectionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'term_id' => $this->term_id,
            'code' => $this->code,
            'name' => $this->name,
            'students_count' => $this->whenCounted('students'),
            'term' => new TermResource($this->whenLoaded('term')),
        ];
    }
}
