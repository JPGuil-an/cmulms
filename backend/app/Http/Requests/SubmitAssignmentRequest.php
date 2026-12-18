<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class SubmitAssignmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('submit', $this->route('assignment'));
    }

    public function rules(): array
    {
        $cfg = config('lms.assignments');

        return [
            'files' => ['sometimes', 'array', 'max:10'],
            // Extension and size are checked here; files are stored under random names on a private disk
            // and only ever served as downloads with nosniff, so a renamed file cannot run in the browser.
            'files.*' => ['file', 'max:'.$cfg['max_kb'], 'extensions:'.implode(',', $cfg['extensions'])],
            'text' => ['nullable', 'string', 'max:20000'],
        ];
    }

    public function messages(): array
    {
        return ['files.*.extensions' => 'This file type is not accepted. Upload documents, images, archives or source code.',
            'files.*.max' => 'Each file must be at most '.round(config('lms.assignments.max_kb') / 1024).' MB.'];
    }
}
