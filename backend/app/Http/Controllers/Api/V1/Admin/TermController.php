<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\TermResource;
use App\Models\Term;
use App\Services\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TermController extends Controller
{
    public function index()
    {
        return TermResource::collection(Term::orderByDesc('school_year')->orderByDesc('id')->get());
    }

    public function store(Request $request): TermResource
    {
        $term = DB::transaction(fn () => $this->save(new Term, $this->validated($request)));
        AuditLogger::log('term.created', $term);

        return new TermResource($term);
    }

    public function show(Term $term): TermResource
    {
        return new TermResource($term);
    }

    public function update(Request $request, Term $term): TermResource
    {
        $term = DB::transaction(fn () => $this->save($term, $this->validated($request, true)));
        AuditLogger::log('term.updated', $term);

        return new TermResource($term);
    }

    public function destroy(Term $term)
    {
        abort_if($term->courses()->exists(), 409, 'This term has courses and cannot be deleted.');
        $term->delete();
        AuditLogger::log('term.deleted', $term);

        return response()->noContent();
    }

    private function validated(Request $request, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:100'],
            'school_year' => [$req, 'string', 'regex:/^\d{4}-\d{4}$/'],
            'semester' => [$req, 'string', 'in:1st,2nd,summer'],
            'starts_on' => ['nullable', 'date'],
            'ends_on' => ['nullable', 'date', 'after_or_equal:starts_on'],
            'is_current' => ['sometimes', 'boolean'],
        ]);
    }

    private function save(Term $term, array $data): Term
    {
        if (! empty($data['is_current'])) {
            Term::where('is_current', true)->whereKeyNot($term->id ?? 0)->update(['is_current' => false]);
        }
        $term->fill($data)->save();

        return $term;
    }
}
