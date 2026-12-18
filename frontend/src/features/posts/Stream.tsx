import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { activitiesApi } from '@/api/activities';
import { postsApi } from '@/api/posts';
import type { Course, Post } from '@/api/types';
import { Countdown, StatusBadge } from '@/components/Countdown';
import { toast } from '@/components/toast';
import { Alert, Badge, Button, Card, EmptyState, PageLoader, cx } from '@/components/ui';
import { useServerClock } from '@/hooks/useServerClock';
import { formatDateTime, relativeTime } from '@/lib/time';
import { AttachmentList } from './AttachmentList';
import { Comments } from './Comments';
import { PostComposer } from './PostComposer';

export function Stream({ course }: { course: Course }) {
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<Post | undefined>();
  const { hash } = useLocation();
  const q = useInfiniteQuery({
    queryKey: ['posts', course.id],
    queryFn: ({ pageParam }) => postsApi.list(course.id, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  });
  const posts = q.data?.pages.flatMap((p) => p.data) ?? [];

  // Deep links from notifications and the dashboard: /courses/1#post-12
  useEffect(() => {
    if (!hash.startsWith('#post-') || !posts.length) return;
    const el = document.getElementById(hash.slice(1));
    if (el) { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); }
  }, [hash, posts.length]);

  return (
    <div className="space-y-4">
      {course.description && <Card className="p-4"><p className="whitespace-pre-line text-sm text-slate-700">{course.description}</p></Card>}
      {course.can.manage && (
        <Card className="flex items-center justify-between gap-3 p-4">
          <p className="text-sm text-slate-600">Share an announcement or material with the class.</p>
          <Button onClick={() => setComposing(true)}>New post</Button>
        </Card>
      )}
      {q.isLoading ? <PageLoader /> : q.error ? <Alert>{q.error.message}</Alert> : posts.length ? (
        <>
          {posts.map((p) => <PostCard key={p.id} post={p} highlighted={hash === `#post-${p.id}`} onEdit={() => setEditing(p)} />)}
          {q.hasNextPage && (
            <div className="text-center"><Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Load older posts</Button></div>
          )}
        </>
      ) : <EmptyState title="No posts yet">Announcements and materials will appear here.</EmptyState>}
      {course.can.manage && (
        <>
          <PostComposer open={composing} onClose={() => setComposing(false)} courseId={course.id} />
          <PostComposer open={!!editing} onClose={() => setEditing(undefined)} courseId={course.id} post={editing} />
        </>
      )}
    </div>
  );
}

function PostCard({ post: p, highlighted, onEdit }: { post: Post; highlighted: boolean; onEdit: () => void }) {
  const qc = useQueryClient();
  const now = useServerClock(60_000);
  const [showComments, setShowComments] = useState(false);
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['posts', p.course_id] });
    qc.invalidateQueries({ queryKey: ['activities', p.course_id] });
    qc.invalidateQueries({ queryKey: ['me', 'dashboard'] });
  };
  const pin = useMutation({ mutationFn: () => postsApi.update(p.id, { is_pinned: !p.is_pinned }), onSuccess: invalidate, onError: (e: Error) => toast.error(e.message) });
  const del = useMutation({
    mutationFn: () => postsApi.remove(p.id),
    onSuccess: () => { invalidate(); toast.success('Post deleted.'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const a = p.activity;
  const myStatus = a?.my_status;
  const done = myStatus === 'done' || myStatus === 'late';
  const mark = useMutation({
    mutationFn: () => activitiesApi.setProgress(a!.id, done ? 'not_started' : 'done'),
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });
  const shownAt = p.publish_at ?? p.created_at;

  return (
    <article id={`post-${p.id}`} tabIndex={-1} aria-labelledby={`post-${p.id}-title`}
      className={cx('scroll-mt-4 rounded-lg bg-white p-4 shadow-sm ring-1 focus:outline-none sm:p-5', highlighted ? 'ring-2 ring-brand-500' : 'ring-slate-200')}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {p.is_pinned && <Badge tone="amber">📌 Pinned</Badge>}
            <Badge tone={p.type === 'announcement' ? 'sky' : 'green'}>{p.type === 'announcement' ? 'Announcement' : 'Material'}</Badge>
            {p.is_scheduled && <Badge tone="slate">Scheduled · {formatDateTime(p.publish_at)}</Badge>}
          </div>
          <h3 id={`post-${p.id}-title`} className="mt-1 text-base font-semibold text-slate-900">{p.title}</h3>
          <p className="text-xs text-slate-500">
            {p.author?.full_name} · <time dateTime={shownAt} title={formatDateTime(shownAt)}>{p.is_scheduled ? `publishes ${relativeTime(shownAt, now)}` : relativeTime(shownAt, now)}</time>
          </p>
        </div>
        {p.can.update && (
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => pin.mutate()} loading={pin.isPending}>{p.is_pinned ? 'Unpin' : 'Pin'}</Button>
            <Button size="sm" variant="ghost" onClick={onEdit}>Edit</Button>
            <Button size="sm" variant="ghost" loading={del.isPending}
              onClick={() => { if (window.confirm(`Delete “${p.title}”?${a ? ' Its to-do will be removed too.' : ''}`)) del.mutate(); }}>Delete</Button>
          </div>
        )}
      </header>
      {p.body && <p className="mt-3 whitespace-pre-line break-words text-sm text-slate-800">{p.body}</p>}
      <AttachmentList items={p.attachments ?? []} />

      {a && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md bg-brand-50 px-3 py-2 text-sm">
          <span className="font-medium text-brand-800">To read</span>
          {a.due_at && <span>Due {formatDateTime(a.due_at)}</span>}
          {a.due_at && !done && <Countdown dueAt={a.due_at} className="font-medium" />}
          {myStatus && <StatusBadge status={myStatus} />}
          {myStatus && (
            <Button size="sm" variant={done ? 'ghost' : 'primary'} loading={mark.isPending} onClick={() => mark.mutate()}>
              {done ? 'Undo' : 'Mark as done'}
            </Button>
          )}
          {a.completed_count !== undefined && <span className="text-slate-600">{a.completed_count} completed</span>}
        </div>
      )}

      <footer className="mt-3">
        {(p.comments_enabled || (p.comments_count ?? 0) > 0) && (
          <button type="button" className="text-sm font-medium text-slate-600 hover:text-brand-700" aria-expanded={showComments} onClick={() => setShowComments((s) => !s)}>
            💬 {p.comments_count ?? 0} comment{p.comments_count === 1 ? '' : 's'}
          </button>
        )}
        {showComments && <Comments post={p} />}
      </footer>
    </article>
  );
}
