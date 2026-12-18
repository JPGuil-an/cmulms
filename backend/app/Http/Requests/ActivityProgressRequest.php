<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class ActivityProgressRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('progress', $this->route('activity'));
    }

    public function rules(): array
    {
        // The client says what it did; the server decides "late" and all timestamps.
        return ['status' => ['required', 'in:not_started,in_progress,done']];
    }
}
