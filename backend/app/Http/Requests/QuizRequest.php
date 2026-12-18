<?php

namespace App\Http\Requests;

use App\Models\Quiz;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class QuizRequest extends FormRequest
{
    public function authorize(): bool
    {
        $quiz = $this->route('quiz');

        return $quiz instanceof Quiz ? $this->user()->can('manage', $quiz) : $this->user()->can('manage', $this->route('course'));
    }

    protected function prepareForValidation(): void
    {
        $quiz = $this->route('quiz');
        if ($quiz instanceof Quiz) {
            // Validate the window against stored values when only one end is sent.
            $this->merge([
                'opens_at' => $this->exists('opens_at') ? $this->input('opens_at') : $quiz->opens_at?->toIso8601String(),
                'closes_at' => $this->exists('closes_at') ? $this->input('closes_at') : $quiz->closes_at?->toIso8601String(),
                'violation_policy' => $this->input('violation_policy', $quiz->violation_policy),
            ]);
        }
    }

    public function rules(): array
    {
        $req = $this->route('quiz') ? 'sometimes' : 'required';
        $when = Rule::in(['immediately', 'after_close', 'never']);

        return [
            'title' => [$req, 'string', 'max:200'],
            'instructions' => ['nullable', 'string', 'max:10000'],
            'opens_at' => ['nullable', 'date'],
            'closes_at' => ['nullable', 'date', 'after:opens_at'],
            'time_limit_minutes' => ['nullable', 'integer', 'min:1', 'max:600'],
            'max_attempts' => ['sometimes', 'integer', 'min:1', 'max:20'],
            'scoring_method' => ['sometimes', Rule::in(['highest', 'last', 'average'])],
            'shuffle_questions' => ['sometimes', 'boolean'],
            'shuffle_options' => ['sometimes', 'boolean'],
            'camera_required' => ['sometimes', 'boolean'],
            'fullscreen_required' => ['sometimes', 'boolean'],
            'desktop_only' => ['sometimes', 'boolean'],
            'violation_policy' => ['sometimes', Rule::in(['log_only', 'warn', 'auto_submit'])],
            'violation_threshold' => ['nullable', 'required_if:violation_policy,auto_submit', 'integer', 'min:1', 'max:100'],
            'review_settings' => ['sometimes', 'array'],
            'review_settings.show_score' => ['required_with:review_settings', $when],
            'review_settings.show_answers' => ['required_with:review_settings', $when],
            'is_published' => ['sometimes', 'boolean'],
            'grade_category_id' => ['sometimes', 'nullable', 'integer', Rule::exists('grade_categories', 'id')
                ->where('course_id', $this->route('quiz')?->course_id ?? $this->route('course')?->id)],
            'rules' => ['sometimes', 'array', 'max:20'],
            'rules.*.pool_id' => ['required', 'integer'],
            'rules.*.pick_count' => ['required', 'integer', 'min:1', 'max:200'],
            'rules.*.points_override' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ];
    }

    public function messages(): array
    {
        return ['closes_at.after' => 'The closing time must be after the opening time.',
            'violation_threshold.required_if' => 'Set how many violations trigger an automatic submit.'];
    }
}
