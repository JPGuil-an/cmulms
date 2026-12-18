<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\ActivityProgressRequest;
use App\Http\Resources\ActivityResource;
use App\Models\Activity;
use App\Models\ActivityProgress;
use App\Models\Course;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class ActivityController extends Controller
{
    public function index(Request $request, Course $course): AnonymousResourceCollection
    {
        $this->authorize('view', $course);
        $user = $request->user();
        $manage = $user->can('manage', $course);

        $q = $course->activities()
            ->unless($manage, fn ($q) => $q->visible()->with(['progress' => fn ($p) => $p->where('user_id', $user->id)]))
            ->when($manage, fn ($q) => $q->withCount(['progress as completed_count' => fn ($p) => $p->whereIn('status', ActivityProgress::COMPLETED)]))
            ->orderByRaw('due_at is null')->orderBy('due_at')->orderBy('id');

        return ActivityResource::collection($q->get())->additional(['server_now' => now()->toIso8601String()]);
    }

    /**
     * Student self-reports progress on a reading. The server stamps all times and decides
     * whether a completion is "late" (after due_at).
     */
    public function progress(ActivityProgressRequest $request, Activity $activity)
    {
        $user = $request->user();
        $now = now();
        $p = ActivityProgress::firstOrNew(['activity_id' => $activity->id, 'user_id' => $user->id]);

        switch ($request->input('status')) {
            case 'done':
                if (! in_array($p->status, ActivityProgress::COMPLETED, true)) {
                    $p->status = $activity->due_at && $now->gt($activity->due_at) ? 'late' : 'done';
                    $p->completed_at = $now;
                    $p->started_at ??= $now;
                }
                break;
            case 'in_progress':
                $p->status = 'in_progress';
                $p->started_at ??= $now;
                $p->completed_at = null;
                break;
            default:
                $p->status = 'not_started';
                $p->started_at = null;
                $p->completed_at = null;
        }
        $p->save();

        return response()->json([
            'activity_id' => $activity->id,
            'status' => $p->status,
            'started_at' => $p->started_at?->toIso8601String(),
            'completed_at' => $p->completed_at?->toIso8601String(),
            'server_now' => $now->toIso8601String(),
        ]);
    }
}
