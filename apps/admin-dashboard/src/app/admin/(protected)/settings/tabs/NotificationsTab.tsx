'use client';
import { useState } from 'react';

type Props = { config: { email_new_lead: boolean } };

export default function NotificationsTab({ config }: Props) {
  const [emailNewLead, setEmailNewLead] = useState(config.email_new_lead);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');

  async function toggle(value: boolean) {
    setEmailNewLead(value);
    setStatus('saving');
    try {
      const res = await fetch('/api/settings/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email_new_lead: value }),
      });
      setStatus(res.ok ? 'idle' : 'error');
      if (!res.ok) setEmailNewLead(!value); // revert on error
    } catch {
      setStatus('error');
      setEmailNewLead(!value);
    }
  }

  return (
    <div className="max-w-md space-y-4">
      <div className="flex items-center justify-between rounded-lg border border-gray-200 p-4">
        <div>
          <p className="text-sm font-medium text-gray-900">Email for new leads</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Receive an email when the voice agent captures a new lead.
          </p>
        </div>
        <button
          role="switch"
          aria-checked={emailNewLead}
          disabled={status === 'saving'}
          onClick={() => toggle(!emailNewLead)}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 ${
            emailNewLead ? 'bg-blue-600' : 'bg-gray-200'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${
              emailNewLead ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
      {status === 'error' && (
        <p className="text-sm text-red-600">Failed to save. Please try again.</p>
      )}
    </div>
  );
}
