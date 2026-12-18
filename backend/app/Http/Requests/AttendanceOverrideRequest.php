<?php

namespace App\Http\Requests;

use App\Models\AttendanceRecord;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AttendanceOverrideRequest extends FormRequest
{
    public function authorize(): bool
    {
        $record = $this->route('record');

        return $record instanceof AttendanceRecord
            ? $this->user()->can('update', $record)
            : $this->user()->can('manage', $this->route('session'));
    }

    public function rules(): array
    {
        return [
            'user_id' => [$this->route('record') ? 'prohibited' : 'required', 'integer', 'exists:users,id'],
            'status' => ['required', Rule::in(AttendanceRecord::STATUSES)],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ];
    }
}
