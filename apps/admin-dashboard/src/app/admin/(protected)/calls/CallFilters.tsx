'use client';

import { useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

const OUTCOME_OPTIONS = [
  'all',
  'booked',
  'escalated',
  'resolved',
  'voicemail',
  'completed',
] as const;

function labelFor(outcome: string): string {
  if (outcome === 'all') return 'All outcomes';
  return outcome.charAt(0).toUpperCase() + outcome.slice(1);
}

type FilterKey = 'outcome' | 'start' | 'end';

export default function CallFilters() {
  const router = useRouter();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const currentOutcome = params.get('outcome') ?? 'all';
  const currentStart = params.get('start') ?? '';
  const currentEnd = params.get('end') ?? '';

  function updateParam(key: FilterKey, value: string) {
    const next = new URLSearchParams(params.toString());
    if (!value || (key === 'outcome' && value === 'all')) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    const qs = next.toString();
    startTransition(() => {
      router.push(`/admin/calls${qs ? `?${qs}` : ''}`);
    });
  }

  function clearAll() {
    startTransition(() => {
      router.push('/admin/calls');
    });
  }

  const hasAnyFilter = Boolean(currentStart || currentEnd || currentOutcome !== 'all');

  return (
    <div className="flex flex-wrap items-end gap-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="w-48">
        <label className="label" htmlFor="call-outcome">
          Outcome
        </label>
        <select
          id="call-outcome"
          className="input"
          value={currentOutcome}
          disabled={isPending}
          onChange={(e) => updateParam('outcome', e.target.value)}
        >
          {OUTCOME_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {labelFor(s)}
            </option>
          ))}
        </select>
      </div>

      <div className="w-48">
        <label className="label" htmlFor="call-start">
          From date
        </label>
        <input
          id="call-start"
          type="date"
          className="input"
          value={currentStart}
          disabled={isPending}
          max={currentEnd || undefined}
          onChange={(e) => updateParam('start', e.target.value)}
        />
      </div>

      <div className="w-48">
        <label className="label" htmlFor="call-end">
          To date
        </label>
        <input
          id="call-end"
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
