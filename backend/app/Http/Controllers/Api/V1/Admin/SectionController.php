<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\SectionResource;
use App\Models\Section;
use App\Services\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SectionController extends Controller
{
    public function index(Request $request)
    {
        return SectionResource::collection(Section::with('term')->withCount('students')
            ->when($request->filled('term_id'), fn ($q) => $q->where('term_id', $request->integer('term_id')))
            ->orderBy('code')->paginate(100));
    }

    public function store(Request $request): SectionResource
    {
        $data = $request->validate([
            'term_id' => ['required', 'exists:terms,id'],
            'code' => ['required', 'string', 'max:32', Rule::unique('sections')->where('term_id', $request->input('term_id'))],
            'name' => ['nullable', 'string', 'max:255'],
        ]);
        $section = Section::create($data);
        AuditLogger::log('section.created', $section);

        return new SectionResource($section->load('term'));
    }

    public function show(Section $section): SectionResource
    {
        return new SectionResource($section->load('term')->loadCount('students'));
    }

    public function update(Request $request, Section $section): SectionResource
    {
        $data = $request->validate([
            'code' => ['sometimes', 'string', 'max:32', Rule::unique('sections')->where('term_id', $section->term_id)->ignore($section->id)],
            'name' => ['nullable', 'string', 'max:255'],
        ]);
        $section->update($data);
        AuditLogger::log('section.updated', $section);

        return new SectionResource($section->load('term'));
    }

    public function destroy(Section $section)
    {
        $section->delete();
        AuditLogger::log('section.deleted', $section);

        return response()->noContent();
    }
}
