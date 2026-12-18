<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StorePostRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('manage', $this->route('course'));
    }

    public function rules(): array
    {
        return [
            'type' => ['required', 'in:announcement,material'],
            'title' => ['required', 'string', 'max:255'],
            'body' => ['nullable', 'string', 'max:50000'],
            'is_pinned' => ['boolean'],
            'comments_enabled' => ['boolean'],
            'publish_at' => ['nullable', 'date'],
            // "To read": a material becomes a student to-do with a due date.
            'to_read' => ['boolean', 'prohibited_unless:type,material'],
            'due_at' => ['nullable', 'required_if_accepted:to_read', 'date', 'after_or_equal:publish_at'],
            'points' => ['nullable', 'numeric', 'min:0', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        return [
            'to_read.prohibited_unless' => 'Only materials can be marked "to read".',
            'due_at.required_if_accepted' => 'A due date is required for a "to read" material.',
            'due_at.after_or_equal' => 'The due date must be after the publish time.',
        ];
    }
}
