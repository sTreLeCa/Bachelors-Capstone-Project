'use client';

import { useTransition } from 'react';
import { resyncAppointment } from './actions';

type Props = {
  appointmentId: string;
  currentSyncStatus: string;
};

const FAILED_BUTTON =
  'rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 disabled:opacity-50';

const PENDING_BUTTON =
  'rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 disabled:opacity-50';

export default function ResyncButton({ appointmentId, currentSyncStatus }: Props) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    startTransition(async () => {
      await resyncAppointment(appointmentId);
    });
  }

  const isSynced = currentSyncStatus === 'synced';
  const hasFailed = currentSyncStatus === 'sync_failed';

  const label = isPending
    ? 'Re-syncing…'
    : hasFailed
      ? 'Retry sync'
      : isSynced
        ? 'Re-sync now'
        : 'Re-sync now';

  const className = hasFailed ? FAILED_BUTTON : isSynced ? 'btn-secondary' : PENDING_BUTTON;

  return (
    <button type="button" onClick={handleClick} disabled={isPending} className={className}>
      {label}
    </button>
  );
}
