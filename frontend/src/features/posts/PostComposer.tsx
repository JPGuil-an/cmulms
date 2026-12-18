import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '@/api/client';
import { postsApi, type PostInput } from '@/api/posts';
import type { Attachment, Post } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Field, Input, Modal } from '@/components/ui';
import { isoToManilaInput, manilaInputToIso } from '@/lib/time';
import { formatSize } from './AttachmentList';

const MAX_MB = 25;

const schema = z.object({
  type: z.enum(['announcement', 'material']),
  title: z.string().trim().min(1, 'Enter a title.').max(255),
  body: z.string().max(50000).optional(),
  is_pinned: z.boolean(),
  comments_enabled: z.boolean(),
  scheduled: z.boolean(),
  publish_at: z.string().optional(),
  to_read: z.boolean(),
  due_at: z.string().optional(),
  points: z.string().optional(),
}).superRefine((v, ctx) => {
  if (v.scheduled && !v.publish_at) ctx.addIssue({ code: 'custom', path: ['publish_at'], message: 'Choose when to publish.' });
  if (v.type === 'material' && v.to_read) {
    if (!v.due_at) ctx.addIssue({ code: 'custom', path: ['due_at'], message: 'Choose a due date.' });
    else if (v.scheduled && v.publish_at && v.due_at < v.publish_at) {
      ctx.addIssue({ code: 'custom', path: ['due_at'], message: 'The due date must be after the publish time.' });
    }
  }
  if (v.points && (Number.isNaN(Number(v.points)) || Number(v.points) < 0 || Number(v.points) > 1000)) {
    ctx.addIssue({ code: 'custom', path: ['points'], message: 'Enter 0 to 1000.' });
  }
});
type Values = z.infer<typeof schema>;

type Pending = { key: string; file?: File; url?: string; name?: string };

export function PostComposer({ open, onClose, courseId, post }: { open: boolean; onClose: () => void; courseId: number; post?: Post }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const [link, setLink] = useState({ url: '', name: '' });
  const [linkError, setLinkError] = useState('');
  const { register, handleSubmit, reset, watch, setError, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!open) return;
    setPending([]); setRemoved([]); setLink({ url: '', name: '' }); setLinkError('');
    reset({
      type: post?.type ?? 'announcement',
      title: post?.title ?? '',
      body: post?.body ?? '',
      is_pinned: post?.is_pinned ?? false,
      comments_enabled: post?.comments_enabled ?? true,
      scheduled: !!post?.is_scheduled,
      publish_at: post?.is_scheduled ? isoToManilaInput(post.publish_at) : '',
      to_read: !!post?.activity,
      due_at: isoToManilaInput(post?.activity?.due_at),
      points: post?.activity?.points ? String(Number(post.activity.points)) : '',
    });
  }, [open, post, reset]);

  const type = watch('type');
  const scheduled = watch('scheduled');
  const toRead = watch('to_read');

  const m = useMutation({
    mutationFn: async (v: Values) => {
      const body: PostInput = {
        type: v.type, title: v.title, body: v.body || null,
        is_pinned: v.is_pinned, comments_enabled: v.comments_enabled,
        publish_at: v.scheduled ? manilaInputToIso(v.publish_at ?? '') : (post?.is_scheduled ? null : undefined),
        to_read: v.type === 'material' ? v.to_read : false,
        ...(v.type === 'material' && v.to_read
          ? { due_at: manilaInputToIso(v.due_at ?? ''), points: v.points ? Number(v.points) : null }
          : {}),
      };
      if (body.publish_at === undefined) delete body.publish_at;
      const saved = post ? await postsApi.update(post.id, body) : await postsApi.create(courseId, body);
      const failed: string[] = [];
      for (const id of removed) await postsApi.removeAttachment(id);
      for (const p of pending) {
        try {
          if (p.file) await postsApi.addFile(saved.id, p.file);
          else if (p.url) await postsApi.addLink(saved.id, p.url, p.name);
        } catch (e) {
          failed.push(`${p.file?.name ?? p.url}: ${(e as Error).message}`);
        }
      }
      return { saved, failed };
    },
    onSuccess: ({ saved, failed }) => {
      qc.invalidateQueries({ queryKey: ['posts', courseId] });
      qc.invalidateQueries({ queryKey: ['activities', courseId] });
      qc.invalidateQueries({ queryKey: ['me', 'dashboard'] });
      if (failed.length) toast.error(`Saved, but some attachments failed: ${failed.join('; ')}`);
      else toast.success(post ? 'Post updated.' : saved.is_scheduled ? 'Post scheduled.' : 'Posted.');
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 422) {
        Object.entries(e.errors).forEach(([k, v]) => setError(k as keyof Values, { message: v[0] }));
      }
    },
  });

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next: Pending[] = [];
    for (const f of Array.from(files)) {
      if (f.size > MAX_MB * 1024 * 1024) { toast.error(`${f.name} is larger than ${MAX_MB} MB.`); continue; }
      next.push({ key: `${f.name}-${f.size}-${Math.random()}`, file: f });
    }
    setPending((p) => [...p, ...next]);
    if (fileRef.current) fileRef.current.value = '';
  };

  const addLink = () => {
    try {
      const u = new URL(link.url.trim());
      if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
      setPending((p) => [...p, { key: `link-${Math.random()}`, url: u.toString(), name: link.name.trim() || undefined }]);
      setLink({ url: '', name: '' }); setLinkError('');
    } catch {
      setLinkError('Enter a full http:// or https:// link.');
    }
  };

  const existing: Attachment[] = (post?.attachments ?? []).filter((a) => !removed.includes(a.id));
  const generalError = m.error && !(m.error instanceof ApiError && m.error.status === 422) ? m.error.message : null;

  return (
    <Modal open={open} onClose={onClose} title={post ? 'Edit post' : 'New post'} wide
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="post-form" loading={m.isPending}>{post ? 'Save' : scheduled ? 'Schedule' : 'Post'}</Button>
      </>}>
      <form id="post-form" className="space-y-4" onSubmit={handleSubmit((v) => m.mutate(v))} noValidate>
        {generalError && <Alert>{generalError}</Alert>}
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Type</legend>
          <div className="mt-1 flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" value="announcement" {...register('type')} /> Announcement</label>
            <label className="flex items-center gap-2"><input type="radio" value="material" {...register('type')} /> Material</label>
          </div>
        </fieldset>
        <Field label="Title" error={errors.title?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} invalid={!!errors.title} {...register('title')} />}
        </Field>
        <Field label="Message" error={errors.body?.message} hint="Plain text. Line breaks are kept.">
          {(id, d) => <textarea id={id} aria-describedby={d} rows={6} className="block w-full rounded-md border-0 px-3 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-600" {...register('body')} />}
        </Field>

        <div className="space-y-2 rounded-md bg-slate-50 p-3">
          <p className="text-sm font-medium text-slate-700">Attachments</p>
          <ul className="space-y-1 text-sm">
            {existing.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2">
                <span className="truncate">{a.kind === 'link' ? '🔗' : '📄'} {a.name}</span>
                <Button size="sm" variant="ghost" onClick={() => setRemoved((r) => [...r, a.id])} aria-label={`Remove ${a.name}`}>Remove</Button>
              </li>
            ))}
            {pending.map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-2">
                <span className="truncate">{p.file ? `📄 ${p.file.name} (${formatSize(p.file.size)})` : `🔗 ${p.name ?? p.url}`} <span className="text-xs text-slate-500">· uploads on save</span></span>
                <Button size="sm" variant="ghost" onClick={() => setPending((x) => x.filter((y) => y.key !== p.key))} aria-label="Remove attachment">Remove</Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-2">
            <input ref={fileRef} type="file" multiple className="sr-only" id="post-files" onChange={(e) => addFiles(e.target.files)} />
            <label htmlFor="post-files" className="cursor-pointer rounded-md bg-white px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">Add files</label>
            <span className="text-xs text-slate-500">Up to {MAX_MB} MB each: PDF, Office, images, ZIP, video.</span>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <Input aria-label="Link URL" placeholder="https://…" value={link.url} onChange={(e) => setLink((l) => ({ ...l, url: e.target.value }))} className="min-w-0 flex-1" />
            <Input aria-label="Link name (optional)" placeholder="Name (optional)" value={link.name} onChange={(e) => setLink((l) => ({ ...l, name: e.target.value }))} className="w-40" />
            <Button size="sm" variant="secondary" onClick={addLink} disabled={!link.url.trim()}>Add link</Button>
          </div>
          {linkError && <p className="text-sm text-red-600">{linkError}</p>}
        </div>

        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <label className="flex items-center gap-2"><input type="checkbox" {...register('is_pinned')} /> Pin to the top of the stream</label>
          <label className="flex items-center gap-2"><input type="checkbox" {...register('comments_enabled')} /> Allow comments</label>
          <label className="flex items-center gap-2"><input type="checkbox" {...register('scheduled')} /> Schedule for later</label>
          {type === 'material' && <label className="flex items-center gap-2"><input type="checkbox" {...register('to_read')} /> Students must read this (adds a to-do)</label>}
        </div>

        {scheduled && (
          <Field label="Publish at (Philippine time)" error={errors.publish_at?.message} hint="Students see the post and get notified at this time.">
            {(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" invalid={!!errors.publish_at} {...register('publish_at')} />}
          </Field>
        )}
        {type === 'material' && toRead && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Due (Philippine time)" error={errors.due_at?.message}>
              {(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" invalid={!!errors.due_at} {...register('due_at')} />}
            </Field>
            <Field label="Points (optional)" error={errors.points?.message}>
              {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" invalid={!!errors.points} {...register('points')} />}
            </Field>
          </div>
        )}
      </form>
    </Modal>
  );
}
