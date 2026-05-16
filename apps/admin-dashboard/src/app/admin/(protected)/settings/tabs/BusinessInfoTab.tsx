'use client';
import { useState } from 'react';

type Tenant = { name: string; address: string | null; phone: string | null; timezone: string };

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
];

export default function BusinessInfoTab({ tenant }: { tenant: Tenant }) {
  const [form, setForm] = useState({
    name: tenant.name,
    address: tenant.address ?? '',
    phone: tenant.phone ?? '',
    timezone: tenant.timezone,
  });
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errMsg, setErrMsg] = useState('');

  const set =
    (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('saving');
    setErrMsg('');
    try {
      const res = await fetch('/api/settings/business-info', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          address: form.address || null,
          phone: form.phone || null,
          timezone: form.timezone,
        }),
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
    <form onSubmit={handleSubmit} className="space-y-5 max-w-md">
      <div>
        <label className="label">
          Business name <span className="text-red-500">*</span>
        </label>
        <input type="text" required value={form.name} onChange={set('name')} className="input" />
      </div>
      <div>
        <label className="label">Address</label>
        <input type="text" value={form.address} onChange={set('address')} className="input" />
      </div>
      <div>
        <label className="label">Phone</label>
        <input type="tel" value={form.phone} onChange={set('phone')} className="input" />
      </div>
      <div>
        <label className="label">
          Timezone <span className="text-red-500">*</span>
        </label>
        <select value={form.timezone} onChange={set('timezone')} className="input">
          {TIMEZONES.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
      </div>

      {errMsg && <p className="text-sm text-red-600">{errMsg}</p>}

      <button type="submit" disabled={status === 'saving'} className="btn-primary">
        {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved!' : 'Save changes'}
      </button>
    </form>
  );
}
