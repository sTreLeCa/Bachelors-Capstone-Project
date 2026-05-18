'use client';

import { useRef, useTransition } from 'react';
import { addLeadNote } from './actions';

type Props = {
  leadId: string;
};

export default function AddNoteForm({ leadId }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const body = String(formData.get('body') ?? '').trim();
    if (!body) return;

    startTransition(async () => {
      await addLeadNote(leadId, body);
      formRef.current?.reset();
    });
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-3">
      <div>
        <label className="label" htmlFor="note-body">
          Add a note
        </label>
        <textarea
          id="note-body"
          name="body"
          required
          rows={3}
          disabled={isPending}
          placeholder="Add follow-up details, conversation notes, next steps…"
          className="input resize-y"
        />
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={isPending} className="btn-primary">
          {isPending ? 'Saving…' : 'Add note'}
        </button>
      </div>
    </form>
  );
}
