<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class GradeSubmissionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('manage', $this->route('assignment'));
    }

    public function rules(): array
    {
        return [
            'score' => ['required', 'numeric', 'min:0', 'max:'.(float) $this->route('assignment')->max_points],
            'feedback' => ['nullable', 'string', 'max:10000'],
            'penalty_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ];
    }
}
