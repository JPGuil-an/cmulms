<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ConsentLog;
use App\Services\AuditLogger;
use Illuminate\Http\Request;

class PrivacyController extends Controller
{
    /** Public: readable before signing in. */
    public function notice()
    {
        return response()->json([...config('privacy'), 'exam_disclosure' => config('disclosure')]);
    }

    public function acknowledge(Request $request)
    {
        $data = $request->validate(['version' => ['required', 'string']]);
        if ($data['version'] !== config('privacy.version')) {
            return response()->json(['message' => 'The privacy notice has changed. Please reload and read the current version.', 'code' => 'stale_version'], 409);
        }
        $user = $request->user();
        if ($user->privacy_ack_version !== $data['version']) {
            $now = now();
            ConsentLog::create(['user_id' => $user->id, 'document_type' => 'privacy_notice', 'version' => $data['version'],
                'accepted_at' => $now, 'ip' => $request->ip()]);
            $user->forceFill(['privacy_ack_version' => $data['version'], 'privacy_ack_at' => $now])->save();
            AuditLogger::log('privacy.acknowledged', $user, ['version' => $data['version']]);
        }

        return response()->json(['privacy_ack_version' => $user->privacy_ack_version, 'privacy_ack_at' => $user->privacy_ack_at?->toIso8601String()]);
    }

    /** The user's own consent history (right to be informed / access). */
    public function history(Request $request)
    {
        return response()->json(['data' => ConsentLog::where('user_id', $request->user()->id)->latest('accepted_at')->latest('id')->limit(200)
            ->get(['document_type', 'version', 'accepted_at', 'ip'])]);
    }
}
