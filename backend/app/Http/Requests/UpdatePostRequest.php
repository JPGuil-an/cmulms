<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdatePostRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('update', $this->route('post'));
    }

    public function rules(): array
    {
        $type = $this->input('type', $this->route('post')->type);

        return [
            'type' => ['sometimes', 'in:announcement,material'],
            'title' => ['sometimes', 'required', 'string', 'max:255'],
            'body' => ['sometimes', 'nullable', 'string', 'max:50000'],
            'is_pinned' => ['sometimes', 'boolean'],
            'comments_enabled' => ['sometimes', 'boolean'],
            'publish_at' => ['sometimes', 'nullable', 'date'],
            'to_read' => ['sometimes', 'boolean', $type === 'material' ? 'nullable' : 'declined'],
            'due_at' => ['sometimes', 'nullable', 'required_if_accepted:to_read', 'date'],
            'points' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        return [
            'to_read.declined' => 'Only materials can be marked "to read".',
            'due_at.required_if_accepted' => 'A due date is required for a "to read" material.',
        ];
    }
}
