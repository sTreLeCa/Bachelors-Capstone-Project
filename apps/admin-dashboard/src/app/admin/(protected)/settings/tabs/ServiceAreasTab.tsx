'use client';
import { useState } from 'react';

type Area = { id: string; zip_code: string };

export default function ServiceAreasTab({ areas }: { areas: Area[] }) {
  const [list, setList] = useState<Area[]>(areas);
  const [input, setInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const zip = input.trim();
    if (!/^\d{5}$/.test(zip)) {
      setAddError('Enter a 5-digit zip code');
      return;
    }
    setAdding(true);
    setAddError('');
    try {
      const res = await fetch('/api/settings/service-areas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zip_code: zip }),
      });
      if (res.ok) {
        setList((prev) =>
          [...prev, { id: `${Date.now()}`, zip_code: zip }].sort((a, b) =>
            a.zip_code.localeCompare(b.zip_code),
          ),
        );
        setInput('');
      } else {
        const d = (await res.json()) as { error?: string };
        setAddError(typeof d.error === 'string' ? d.error : 'Failed to add');
      }
    } catch {
      setAddError('Network error');
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(zip: string) {
    setRemoving(zip);
    try {
      const res = await fetch(`/api/settings/service-areas/${encodeURIComponent(zip)}`, {
        method: 'DELETE',
      });
      if (res.ok) setList((prev) => prev.filter((a) => a.zip_code !== zip));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="max-w-sm space-y-4">
      {list.length === 0 ? (
        <p className="text-sm text-gray-500">No service areas added yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
          {list.map((area) => (
            <li key={area.zip_code} className="flex items-center justify-between px-4 py-2.5">
              <span className="text-sm font-mono text-gray-800">{area.zip_code}</span>
              <button
                onClick={() => handleRemove(area.zip_code)}
                disabled={removing === area.zip_code}
                className="text-xs text-red-600 hover:text-red-700 disabled:opacity-40"
              >
                {removing === area.zip_code ? 'Removing…' : 'Remove'}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          placeholder="e.g. 60601"
          maxLength={5}
          value={input}
          onChange={(e) => {
            setInput(e.target.value.replace(/\D/g, ''));
            setAddError('');
          }}
          className="input flex-1"
        />
        <button type="submit" disabled={adding} className="btn-primary whitespace-nowrap">
          {adding ? 'Adding…' : 'Add zip'}
        </button>
      </form>
      {addError && <p className="text-sm text-red-600">{addError}</p>}
    </div>
  );
}
