<?php

namespace App\Http\Resources;

use App\Models\Question;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Staff view of a question, including the correct option. Never sent to students. @mixin Question */
class QuestionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'pool_id' => $this->pool_id,
            'type' => $this->type,
            'body' => $this->body,
            'points' => $this->points,
            'difficulty' => $this->difficulty,
            'explanation' => $this->explanation,
            'used' => (bool) ($this->used ?? false),
            'options' => $this->whenLoaded('options', fn () => $this->options->map(fn ($o) => [
                'id' => $o->id, 'body' => $o->body, 'is_correct' => $o->is_correct, 'position' => $o->position,
            ])),
        ];
    }
}
