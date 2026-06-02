'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  endpoint: string;
  redirectTo?: string;
  label?: string;
  confirmMessage?: string;
};

export default function DeleteButton({
  endpoint,
  redirectTo,
  label = 'Delete',
  confirmMessage = 'Are you sure you want to delete this? This cannot be undone.',
}: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleDelete() {
    if (!window.confirm(confirmMessage)) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(endpoint, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError((body as { error?: string }).error ?? 'Delete failed');
        setLoading(false);
        return;
      }
      if (redirectTo) {
        router.push(redirectTo);
      } else {
        router.refresh();
      }
    } catch {
      setError('Network error');
      setLoading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        onClick={handleDelete}
        disabled={loading}
        className="rounded-md border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
      >
        {loading ? 'Deleting…' : label}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
