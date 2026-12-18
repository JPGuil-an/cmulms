<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateCourseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('update', $this->route('course'));
    }

    public function rules(): array
    {
        return [
            'code' => ['sometimes', 'string', 'max:32'],
            'title' => ['sometimes', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'term_id' => ['nullable', 'integer', 'exists:terms,id'],
            'is_archived' => ['sometimes', 'boolean'],
            'co_teacher_ids' => ['sometimes', 'array'],
            'co_teacher_ids.*' => ['integer', Rule::exists('users', 'id')->where('role', 'teacher')],
        ];
    }
}
