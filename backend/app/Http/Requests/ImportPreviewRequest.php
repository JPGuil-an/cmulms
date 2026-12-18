<?php

namespace App\Http\Requests;

use App\Models\ImportBatch;
use Illuminate\Foundation\Http\FormRequest;

class ImportPreviewRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', ImportBatch::class);
    }

    public function rules(): array
    {
        return [
            'file' => ['required', 'file', 'max:5120', 'mimetypes:text/csv,text/plain,application/csv,application/vnd.ms-excel,text/x-csv'],
            'term_id' => ['nullable', 'integer', 'exists:terms,id'],
            'course_id' => ['nullable', 'integer', 'exists:courses,id'],
            'auto_create_sections' => ['sometimes', 'boolean'],
        ];
    }
}
