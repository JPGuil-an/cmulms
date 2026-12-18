<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Resources\SectionResource;
use App\Http\Resources\TermResource;
use App\Http\Resources\UserResource;
use App\Models\Section;
use App\Models\Term;
use App\Models\User;
use Illuminate\Http\Request;

/** Read-only lists teachers need for forms (terms, sections, student search). */
class LookupController extends Controller
{
    public function terms()
    {
        return TermResource::collection(Term::orderByDesc('school_year')->orderByDesc('id')->get());
    }

    public function sections(Request $request)
    {
        $termId = $request->integer('term_id') ?: Term::current()?->id;

        return SectionResource::collection(
            Section::where('term_id', $termId)->withCount('students')->orderBy('code')->get()
        );
    }

    public function students(Request $request)
    {
        $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']]);
        $term = '%'.$request->string('q').'%';

        return UserResource::collection(User::where('role', Role::Student)
            ->where(fn ($w) => $w->where('full_name', 'like', $term)->orWhere('id_number', 'like', $term))
            ->orderBy('last_name')->limit(20)->get());
    }

    public function teachers()
    {
        return UserResource::collection(User::where('role', Role::Teacher)->where('is_active', true)->orderBy('last_name')->get());
    }
}
