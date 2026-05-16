'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = { connected: boolean; status?: string | undefined; error?: string | undefined };

export default function CalendarTab({ connected, status, error }: Props) {
  const router = useRouter();
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState('');

  const feedbackMsg =
    status === 'connected'
      ? 'Google Calendar connected successfully.'
      : error === 'OAuthFailed'
        ? 'Connection failed. Please try again.'
        : error === 'NoCode'
          ? 'Connection cancelled.'
          : '';

  async function handleDisconnect() {
    setDisconnecting(true);
    setDisconnectError('');
    try {
      const res = await fetch('/api/calendar/disconnect', { method: 'POST' });
      if (!res.ok) {
        setDisconnectError('Disconnect failed. Please try again.');
        setDisconnecting(false);
      } else {
        router.refresh();
      }
    } catch {
      setDisconnectError('Network error');
      setDisconnecting(false);
    }
  }

  return (
    <div className="max-w-md space-y-4">
      {feedbackMsg && (
        <p
          className={`text-sm rounded-md px-3 py-2 ${
            status === 'connected' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          }`}
        >
          {feedbackMsg}
        </p>
      )}

      <div className="rounded-lg border border-gray-200 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-900">Google Calendar</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {connected ? 'Connected — appointments sync automatically.' : 'Not connected.'}
            </p>
          </div>
          <span
            className={`text-xs font-medium px-2 py-0.5 rounded-full ${
              connected ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
            }`}
          >
            {connected ? 'Connected' : 'Disconnected'}
          </span>
        </div>

        {connected ? (
          <div className="space-y-2">
            <button
              onClick={handleDisconnect}
              disabled={disconnecting}
              className="rounded-md border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              {disconnecting ? 'Disconnecting…' : 'Disconnect'}
            </button>
            {disconnectError && <p className="text-sm text-red-600">{disconnectError}</p>}
          </div>
        ) : (
          <a href="/api/calendar/auth" className="btn-primary inline-block">
            Connect Google Calendar
          </a>
        )}
      </div>
    </div>
  );
}
