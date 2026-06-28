'use client';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

// Bulk row selection for the admin list pages. The list tables are server
// components, so selection state lives in this client-side context and the
// checkboxes/action bar are dropped into the server-rendered markup.

type BulkSelectContextValue = {
  selected: ReadonlySet<string>;
  toggle: (id: string) => void;
  setMany: (ids: string[], checked: boolean) => void;
  clear: () => void;
};

const BulkSelectContext = createContext<BulkSelectContextValue | null>(null);

function useBulkSelect(): BulkSelectContextValue {
  const ctx = useContext(BulkSelectContext);
  if (!ctx) throw new Error('Bulk select components must be rendered inside BulkSelectProvider');
  return ctx;
}

export function BulkSelectProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setMany = useCallback((ids: string[], checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => setSelected(new Set()), []);

  const value = useMemo(
    () => ({ selected, toggle, setMany, clear }),
    [selected, toggle, setMany, clear],
  );

  return <BulkSelectContext.Provider value={value}>{children}</BulkSelectContext.Provider>;
}

export function BulkSelectCheckbox({ id, label }: { id: string; label?: string }) {
  const { selected, toggle } = useBulkSelect();
  return (
    <input
      type="checkbox"
      aria-label={label ?? 'Select row'}
      checked={selected.has(id)}
      onChange={() => toggle(id)}
      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
    />
  );
}

export function BulkSelectAllCheckbox({ ids }: { ids: string[] }) {
  const { selected, setMany } = useBulkSelect();
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  return (
    <input
      type="checkbox"
      aria-label="Select all rows"
      checked={allSelected}
      disabled={ids.length === 0}
      onChange={() => setMany(ids, !allSelected)}
      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
    />
  );
}

type BulkDeleteBarProps = {
  endpoint: string;
  itemLabel: string; // singular, e.g. "call"
  confirmSuffix?: string; // extra warning appended to the confirm prompt
};

export function BulkDeleteBar({ endpoint, itemLabel, confirmSuffix }: BulkDeleteBarProps) {
  const { selected, clear } = useBulkSelect();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const count = selected.size;
  if (count === 0) return null;

  const noun = count === 1 ? itemLabel : `${itemLabel}s`;

  async function handleDelete() {
    const message = `Delete ${count} ${noun}? This cannot be undone.${confirmSuffix ? ` ${confirmSuffix}` : ''}`;
    if (!window.confirm(message)) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selected) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError((body as { error?: string }).error ?? 'Bulk delete failed');
        setLoading(false);
        return;
      }
      clear();
      setLoading(false);
      router.refresh();
    } catch {
      setError('Network error');
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2">
      <p className="text-sm font-medium text-red-800">
        {count} {noun} selected
      </p>
      <button
        onClick={handleDelete}
        disabled={loading}
        className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
      >
        {loading ? 'Deleting…' : 'Delete selected'}
      </button>
      <button
        onClick={clear}
        disabled={loading}
        className="text-sm font-medium text-gray-600 hover:text-gray-800 disabled:opacity-50"
      >
        Clear selection
      </button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
