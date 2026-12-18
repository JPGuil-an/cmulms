<?php

namespace App\Http\Requests;

use App\Models\Assignment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AssignmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $a = $this->route('assignment');

        return $a instanceof Assignment ? $this->user()->can('manage', $a) : $this->user()->can('manage', $this->route('course'));
    }

    public function rules(): array
    {
        $req = $this->route('assignment') ? 'sometimes' : 'required';
        $courseId = $this->route('assignment')?->course_id ?? $this->route('course')?->id;

        return [
            'title' => [$req, 'string', 'max:200'],
            'instructions' => ['nullable', 'string', 'max:20000'],
            'due_at' => ['nullable', 'date'],
            'max_points' => [$req, 'numeric', 'min:1', 'max:1000'],
            'allow_resubmit' => ['sometimes', 'boolean'],
            'max_files' => ['sometimes', 'integer', 'min:1', 'max:10'],
            'late_policy' => ['sometimes', 'nullable', 'array'],
            'late_policy.accept_late' => ['required_with:late_policy', 'boolean'],
            'late_policy.penalty_per_day' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'late_policy.max_late_days' => ['nullable', 'integer', 'min:1', 'max:60'],
            'grade_category_id' => ['sometimes', 'nullable', 'integer', Rule::exists('grade_categories', 'id')->where('course_id', $courseId)],
            'is_published' => ['sometimes', 'boolean'],
        ];
    }

    public function validated($key = null, $default = null)
    {
        $data = parent::validated($key, $default);
        if ($key === null && array_key_exists('late_policy', $data) && $data['late_policy'] !== null) {
            $p = $data['late_policy'];
            $data['late_policy'] = ['accept_late' => (bool) $p['accept_late'], 'penalty_per_day' => (float) ($p['penalty_per_day'] ?? 0),
                'max_late_days' => isset($p['max_late_days']) ? (int) $p['max_late_days'] : null];
        }

        return $data;
    }
}
