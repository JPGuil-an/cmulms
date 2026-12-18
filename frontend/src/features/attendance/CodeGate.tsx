import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { attendanceApi } from '@/api/attendance';
import { ApiError } from '@/api/client';
import type { AttendanceSession } from '@/api/types';
import { Alert, Button, Field, Input } from '@/components/ui';

export type CaptureGrant = { token: string; expires_at: string };

/**
 * Step 1 of check-in. The code is checked only by the server; the camera screen is not rendered
 * until the server returns a capture token. Sessions without a code still go through this step
 * (one button) so every capture is bound to a server-issued token.
 */
export function CodeGate({ session, onGranted }: { session: AttendanceSession; onGranted: (g: CaptureGrant) => void }) {
  const [code, setCode] = useState('');
  const verify = useMutation({
    mutationFn: () => attendanceApi.verifyCode(session.id, session.requires_code ? code : undefined),
    onSuccess: (r) => onGranted({ token: r.token, expires_at: r.expires_at }),
  });
  const err = verify.error instanceof ApiError
    ? (verify.error.status === 429 ? 'Too many tries. Wait a minute, then try again.' : verify.error.errors.code?.[0] ?? verify.error.message)
    : verify.error ? 'Could not reach the server. Check your connection.' : null;

  return (
    <form noValidate className="max-w-sm space-y-4" onSubmit={(e) => {
      e.preventDefault();
      if (session.requires_code && code.replace(/\s/g, '').length !== 6) return;
      verify.mutate();
    }}>
      {session.requires_code ? (
        <Field label="Access code" error={err ?? undefined} hint="Enter the 6-character code your teacher is showing.">
          {(id, d) => (
            <Input id={id} aria-describedby={d} value={code} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false}
              maxLength={7} invalid={!!err} className="font-mono text-2xl uppercase tracking-widest"
              onChange={(e) => setCode(e.target.value.toUpperCase())} />
          )}
        </Field>
      ) : (
        err && <Alert>{err}</Alert>
      )}
      <Button type="submit" loading={verify.isPending} disabled={session.requires_code && code.replace(/\s/g, '').length !== 6}>
        {session.requires_code ? 'Continue' : 'Start check-in'}
      </Button>
    </form>
  );
}
