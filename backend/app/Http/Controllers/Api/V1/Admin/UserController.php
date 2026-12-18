<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\DefaultPassword;
use App\Services\LoginThrottle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class UserController extends Controller
{
    public function index(Request $request)
    {
        $this->authorize('viewAny', User::class);

        $users = User::query()
            ->when($request->filled('role'), fn ($q) => $q->where('role', $request->string('role')))
            ->when($request->boolean('locked'), fn ($q) => $q->where('locked_until', '>', now()))
            ->when($request->filled('q'), function ($q) use ($request) {
                $t = '%'.$request->string('q').'%';
                $q->where(fn ($w) => $w->where('full_name', 'like', $t)->orWhere('id_number', 'like', $t)->orWhere('email', 'like', $t));
            })
            ->orderBy('last_name')->orderBy('first_name')
            ->paginate(min(100, $request->integer('per_page', 25)));

        return UserResource::collection($users);
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        $data = $request->validated();
        $temp = $data['password'] ?? DefaultPassword::for($data['id_number']);
        $user = User::create([
            ...$data,
            'full_name' => $data['first_name'].' '.$data['last_name'],
            'password' => Hash::make($temp),
            'must_change_password' => true,
        ]);
        AuditLogger::log('user.created', $user, ['role' => $user->role->value]);

        return response()->json([
            'user' => new UserResource($user),
            // Shown once so the admin can hand it over; never retrievable again.
            'temporary_password' => isset($data['password']) ? null : $temp,
        ], 201);
    }

    public function show(User $user): UserResource
    {
        $this->authorize('view', $user);

        return new UserResource($user);
    }

    public function update(UpdateUserRequest $request, User $user): JsonResponse
    {
        $data = $request->validated();
        $before = $user->role->value;

        if (($data['role'] ?? null) && $user->is($request->user()) && $data['role'] !== 'admin') {
            abort(422, 'You cannot remove your own admin role.');
        }

        $user->fill(collect($data)->except('reset_password')->all());
        if (isset($data['first_name']) || isset($data['last_name'])) {
            $user->full_name = $user->first_name.' '.$user->last_name;
        }

        $temp = null;
        if (! empty($data['reset_password'])) {
            $temp = DefaultPassword::for($user->id_number);
            $user->password = Hash::make($temp);
            $user->must_change_password = true;
        }
        $user->save();

        if ($user->role->value !== $before) {
            AuditLogger::log('user.role_changed', $user, ['from' => $before, 'to' => $user->role->value]);
        }
        if ($temp) {
            AuditLogger::log('password.reset_by_admin', $user);
        }
        AuditLogger::log('user.updated', $user, ['fields' => array_keys($data)]);

        return response()->json(['user' => new UserResource($user), 'temporary_password' => $temp]);
    }

    public function unlock(User $user, LoginThrottle $throttle): JsonResponse
    {
        $this->authorize('unlock', $user);
        $throttle->unlock($user);
        AuditLogger::log('user.unlocked', $user);

        return response()->json(['user' => new UserResource($user->fresh())]);
    }
}
