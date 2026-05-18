'use client';

import { useTransition } from 'react';
import { updateLeadStatus } from './actions';

const STATUS_OPTIONS = ['new', 'contacted', 'converted', 'closed'] as const;

type Props = {
  leadId: string;
  currentStatus: string;
};

function labelFor(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function LeadStatusDropdown({ leadId, currentStatus }: Props) {
  const [isPending, startTransition] = useTransition();

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const nextStatus = e.target.value;
    if (nextStatus === currentStatus) return;
    startTransition(async () => {
      await updateLeadStatus(leadId, nextStatus);
    });
  }

  return (
    <div>
      <label className="label" htmlFor="lead-status">
        Status
      </label>
      <select
        id="lead-status"
        defaultValue={currentStatus}
        disabled={isPending}
        onChange={handleChange}
        className="input"
      >
        {STATUS_OPTIONS.map((status) => (
          <option key={status} value={status}>
            {labelFor(status)}
          </option>
        ))}
      </select>
      {isPending && <p className="mt-1 text-xs text-gray-500">Saving…</p>}
    </div>
  );
}
