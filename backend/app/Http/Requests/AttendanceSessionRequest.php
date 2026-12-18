<?php

namespace App\Http\Requests;

use App\Models\AttendanceSession;
use Illuminate\Foundation\Http\FormRequest;

/** Create (POST /courses/{course}/attendance-sessions) and update (PATCH /attendance-sessions/{session}). */
class AttendanceSessionRequest extends FormRequest
{
    public function authorize(): bool
    {
        $session = $this->route('session');

        return $session instanceof AttendanceSession
            ? $this->user()->can('manage', $session)
            : $this->user()->can('manage', $this->route('course'));
    }

    protected function prepareForValidation(): void
    {
        // On update, validate the merged result so the window rules still hold.
        $s = $this->route('session');
        if ($s instanceof AttendanceSession) {
            $this->merge([
                'title' => $this->input('title', $s->title),
                'opens_at' => $this->input('opens_at', $s->opens_at->toIso8601String()),
                'closes_at' => $this->input('closes_at', $s->closes_at->toIso8601String()),
                'late_after' => $this->exists('late_after') ? $this->input('late_after') : $s->late_after?->toIso8601String(),
                'requires_code' => $this->input('requires_code', $s->requires_code),
                'code_rotates_minutes' => $this->exists('code_rotates_minutes') ? $this->input('code_rotates_minutes') : $s->code_rotates_minutes,
            ]);
        }
    }

    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:200'],
            'opens_at' => ['required', 'date'],
            'closes_at' => ['required', 'date', 'after:opens_at'],
            'late_after' => ['nullable', 'date', 'after_or_equal:opens_at', 'before_or_equal:closes_at'],
            'requires_code' => ['boolean'],
            'code_rotates_minutes' => ['nullable', 'integer', 'min:1', 'max:120'],
        ];
    }

    public function messages(): array
    {
        return [
            'closes_at.after' => 'Closing time must be after the opening time.',
            'late_after.after_or_equal' => 'The late threshold must be within the check-in window.',
            'late_after.before_or_equal' => 'The late threshold must be within the check-in window.',
        ];
    }
}
