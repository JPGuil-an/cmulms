<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class LoginRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'id_number' => ['required', 'string', 'max:32'],
            'password' => ['required', 'string', 'max:255'],
        ];
    }
}
