<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreAttachmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('update', $this->route('post'));
    }

    public function rules(): array
    {
        $cfg = config('lms.attachments');

        return [
            'file' => ['required_without:url', 'prohibits:url', 'file', 'max:'.$cfg['max_kb'], 'mimes:'.implode(',', $cfg['mimes'])],
            // http(s) only: blocks javascript: and data: links.
            'url' => ['required_without:file', 'url:http,https', 'max:2048'],
            'name' => ['nullable', 'string', 'max:255'],
        ];
    }
}
