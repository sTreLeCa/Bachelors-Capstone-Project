'use client';

import { useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

const STATUS_OPTIONS = ['all', 'pending', 'confirmed', 'cancelled', 'completed'] as const;

function labelFor(status: string): string {
  if (status === 'all') return 'All statuses';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

type FilterKey = 'status' | 'start' | 'end';

export default function AppointmentFilters() {
  const router = useRouter();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const currentStatus = params.get('status') ?? 'all';
  const currentStart = params.get('start') ?? '';
  const currentEnd = params.get('end') ?? '';

  function updateParam(key: FilterKey, value: string) {
    const next = new URLSearchParams(params.toString());
    if (!value || (key === 'status' && value === 'all')) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    const qs = next.toString();
    startTransition(() => {
      router.push(`/admin/appointments${qs ? `?${qs}` : ''}`);
    });
  }

  function clearAll() {
    startTransition(() => {
      router.push('/admin/appointments');
    });
  }

  const hasAnyFilter = Boolean(currentStart || currentEnd || currentStatus !== 'all');

  return (
    <div className="flex flex-wrap items-end gap-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="w-48">
        <label className="label" htmlFor="apt-status">
          Status
        </label>
        <select
          id="apt-status"
          className="input"
          value={currentStatus}
          disabled={isPending}
          onChange={(e) => updateParam('status', e.target.value)}
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {labelFor(s)}
            </option>
          ))}
        </select>
      </div>

      <div className="w-48">
        <label className="label" htmlFor="apt-start">
          From date
        </label>
        <input
          id="apt-start"
          type="date"
          className="input"
          value={currentStart}
          disabled={isPending}
          max={currentEnd || undefined}
          onChange={(e) => updateParam('start', e.target.value)}
        />
      </div>

      <div className="w-48">
        <label className="label" htmlFor="apt-end">
          To date
        </label>
        <input
          id="apt-end"
          type="date"
          className="input"
          value={currentEnd}
          disabled={isPending}
          min={currentStart || undefined}
          onChange={(e) => updateParam('end', e.target.value)}
        />
      </div>

      {hasAnyFilter && (
        <button type="button" onClick={clearAll} disabled={isPending} className="btn-secondary">
          Clear filters
        </button>
      )}
    </div>
  );
}
