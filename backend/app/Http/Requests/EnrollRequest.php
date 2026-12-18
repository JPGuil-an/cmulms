<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class EnrollRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('manage', $this->route('course'));
    }

    public function rules(): array
    {
        return [
            'user_ids' => ['array', 'required_without_all:id_numbers,section_codes'],
            'user_ids.*' => ['integer'],
            'id_numbers' => ['array'],
            'id_numbers.*' => ['string', 'max:32'],
            'section_codes' => ['array'],
            'section_codes.*' => ['string', 'max:32'],
        ];
    }
}
