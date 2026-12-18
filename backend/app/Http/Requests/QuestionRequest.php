<?php

namespace App\Http\Requests;

use App\Models\Question;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class QuestionRequest extends FormRequest
{
    public function authorize(): bool
    {
        $q = $this->route('question');

        return $q instanceof Question ? $this->user()->can('manage', $q) : $this->user()->can('manage', $this->route('pool'));
    }

    public function rules(): array
    {
        $req = $this->isMethod('post') ? 'required' : 'sometimes';

        return [
            'type' => [$req, Rule::in(Question::TYPES)],
            'body' => [$req, 'string', 'max:5000'],
            'points' => ['sometimes', 'numeric', 'min:0.01', 'max:100'],
            'difficulty' => ['nullable', Rule::in(['easy', 'medium', 'hard'])],
            'explanation' => ['nullable', 'string', 'max:2000'],
            'options' => [$req, 'array', 'min:2', 'max:10'],
            'options.*.body' => ['required', 'string', 'max:1000'],
            'options.*.is_correct' => ['required', 'boolean'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            $options = $this->input('options');
            if (! is_array($options)) {
                return;
            }
            $correct = count(array_filter($options, fn ($o) => filter_var($o['is_correct'] ?? false, FILTER_VALIDATE_BOOLEAN)));
            if ($correct !== 1) {
                $v->errors()->add('options', 'Mark exactly one option as correct.');
            }
            $type = $this->input('type', $this->route('question')?->type);
            if ($type === 'true_false' && count($options) !== 2) {
                $v->errors()->add('options', 'A true/false question has exactly two options.');
            }
        }];
    }
}
