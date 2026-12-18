<?php

namespace App\Http\Requests;

use App\Models\Course;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreCourseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', Course::class);
    }

    public function rules(): array
    {
        return [
            'code' => ['required', 'string', 'max:32'],
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'term_id' => ['nullable', 'integer', 'exists:terms,id'],
            // Only admins may assign another teacher as owner.
            'teacher_id' => [Rule::prohibitedIf(! $this->user()->isAdmin()), 'nullable', 'integer',
                Rule::exists('users', 'id')->where('role', 'teacher')],
        ];
    }
}
