'use client';
import { useState } from 'react';

type HourRow = { day_of_week: number; open_time: string; close_time: string; is_closed: boolean };

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function BusinessHoursTab({ hours }: { hours: HourRow[] }) {
  const [rows, setRows] = useState<HourRow[]>(hours);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errMsg, setErrMsg] = useState('');

  function update(dayOfWeek: number, patch: Partial<HourRow>) {
    setRows((prev) => prev.map((r) => (r.day_of_week === dayOfWeek ? { ...r, ...patch } : r)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('saving');
    setErrMsg('');
    try {
      const res = await fetch('/api/settings/business-hours', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hours: rows }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setErrMsg(typeof d.error === 'string' ? d.error : 'Save failed');
        setStatus('error');
      } else {
        setStatus('saved');
        setTimeout(() => setStatus('idle'), 2500);
      }
    } catch {
      setErrMsg('Network error');
      setStatus('error');
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500">
              <th className="pb-2 font-medium w-28">Day</th>
              <th className="pb-2 font-medium w-36">Open</th>
              <th className="pb-2 font-medium w-36">Close</th>
              <th className="pb-2 font-medium">Closed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.day_of_week} className="align-middle">
                <td className="py-2 pr-4 font-medium text-gray-700">{DAYS[row.day_of_week]}</td>
                <td className="py-2 pr-4">
                  <input
                    type="time"
                    value={row.open_time}
                    disabled={row.is_closed}
                    onChange={(e) => update(row.day_of_week, { open_time: e.target.value })}
                    className="input w-28"
                  />
                </td>
                <td className="py-2 pr-4">
                  <input
                    type="time"
                    value={row.close_time}
                    disabled={row.is_closed}
                    onChange={(e) => update(row.day_of_week, { close_time: e.target.value })}
                    className="input w-28"
                  />
                </td>
                <td className="py-2">
                  <input
                    type="checkbox"
                    checked={row.is_closed}
                    onChange={(e) => update(row.day_of_week, { is_closed: e.target.checked })}
                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {errMsg && <p className="text-sm text-red-600">{errMsg}</p>}

      <button type="submit" disabled={status === 'saving'} className="btn-primary">
        {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved!' : 'Save changes'}
      </button>
    </form>
  );
}
