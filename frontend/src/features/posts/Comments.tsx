import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { postsApi } from '@/api/posts';
import type { Post } from '@/api/types';
import { toast } from '@/components/toast';
import { Button, Spinner } from '@/components/ui';
import { useServerClock } from '@/hooks/useServerClock';
import { formatDateTime, relativeTime } from '@/lib/time';

export function Comments({ post }: { post: Post }) {
  const qc = useQueryClient();
  const key = ['comments', post.id];
  const now = useServerClock(60_000);
  const [body, setBody] = useState('');
  const q = useQuery({ queryKey: key, queryFn: () => postsApi.comments(post.id) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['posts', post.course_id] });
  };
  const add = useMutation({
    mutationFn: () => postsApi.addComment(post.id, body.trim()),
    onSuccess: () => { setBody(''); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (id: number) => postsApi.removeComment(id),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      {q.isLoading ? <Spinner /> : (
        <ul className="space-y-2">
          {q.data?.data.map((c) => (
            <li key={c.id} className="rounded-md bg-slate-50 px-3 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <p>
                  <span className="font-medium">{c.user.full_name}</span>
                  {c.user.role !== 'student' && <span className="ml-1 text-xs text-brand-700">({c.user.role})</span>}
                  <span className="ml-2 text-xs text-slate-500" title={formatDateTime(c.created_at)}>{relativeTime(c.created_at, now)}</span>
                </p>
                {c.can.delete && (
                  <button type="button" className="text-xs text-slate-500 hover:text-red-700" onClick={() => del.mutate(c.id)} aria-label={`Delete comment by ${c.user.full_name}`}>Delete</button>
                )}
              </div>
              <p className="mt-0.5 whitespace-pre-line break-words">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
      {post.can.comment ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) add.mutate(); }}>
          <label htmlFor={`c-${post.id}`} className="sr-only">Add a comment</label>
          <input id={`c-${post.id}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} placeholder="Add a class comment…"
            className="block w-full rounded-md border-0 px-3 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-600" />
          <Button type="submit" size="sm" loading={add.isPending} disabled={!body.trim()}>Send</Button>
        </form>
      ) : !post.comments_enabled && <p className="text-xs text-slate-500">Comments are turned off for this post.</p>}
    </div>
  );
}
