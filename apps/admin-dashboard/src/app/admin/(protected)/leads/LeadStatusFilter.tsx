'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  currentStatus: string;
  statuses: readonly string[];
};

function labelFor(status: string): string {
  if (status === 'all') return 'All statuses';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function LeadStatusFilter({ currentStatus, statuses }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    const params = new URLSearchParams();
    params.set('status', next);
    params.set('page', '1');
    startTransition(() => {
      router.push(`/admin/leads?${params.toString()}`);
    });
  }

  return (
    <div className="w-56">
      <label className="label" htmlFor="lead-status-filter">
        Filter by status
      </label>
      <select
        id="lead-status-filter"
        value={currentStatus}
        onChange={handleChange}
        disabled={isPending}
        className="input"
      >
        {statuses.map((s) => (
          <option key={s} value={s}>
            {labelFor(s)}
          </option>
        ))}
      </select>
    </div>
  );
}
