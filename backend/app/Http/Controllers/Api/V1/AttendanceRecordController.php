<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\AttendanceOverrideRequest;
use App\Http\Resources\AttendanceRecordResource;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\User;
use App\Services\AttendanceService;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AttendanceRecordController extends Controller
{
    public function __construct(private AttendanceService $attendance) {}

    /** Override an existing record. */
    public function update(AttendanceOverrideRequest $request, AttendanceRecord $record): AttendanceRecordResource
    {
        $record = $this->attendance->setStatus($record->session, $record->user, $request->input('status'), $request->input('reason'), $request->user());

        return (new AttendanceRecordResource($record->load('overrider')))->asStaff();
    }

    /** Mark a student who has no record yet (e.g. their camera failed). */
    public function store(AttendanceOverrideRequest $request, AttendanceSession $session): AttendanceRecordResource
    {
        $student = User::findOrFail($request->integer('user_id'));
        if (! $session->course->hasActiveStudent($student)) {
            throw ValidationException::withMessages(['user_id' => 'That student is not enrolled in this course.']);
        }
        $record = $this->attendance->setStatus($session, $student, $request->input('status'), $request->input('reason'), $request->user());

        return (new AttendanceRecordResource($record->load('overrider')))->asStaff();
    }

    /** Served only through a short-lived signed URL, and only to an authorised, signed-in user. */
    public function photo(AttendanceRecord $record): StreamedResponse
    {
        $this->authorize('viewPhoto', $record);
        abort_unless($record->hasPhoto() && Storage::disk($record->photo_disk)->exists($record->photo_path), 404, 'Photo not available.');

        return Storage::disk($record->photo_disk)->response($record->photo_path, null, [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'private, max-age=600',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
