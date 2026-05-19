'use client';

export type AuditEvent = {
  id: string;
  action: string;
  actor: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type Props = {
  events: AuditEvent[];
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getNextAction(metadata: Record<string, unknown> | null): string | null {
  if (!metadata) return null;
  const value = metadata['next_action'];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function getStatus(metadata: Record<string, unknown> | null): string | null {
  if (!metadata) return null;
  const value = metadata['status'];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function actionDotClass(action: string): string {
  if (action.endsWith('.error') || action.endsWith('.validation_failed')) {
    return 'bg-rose-500 ring-rose-100';
  }
  if (action.endsWith('.invoked')) {
    return 'bg-emerald-500 ring-emerald-100';
  }
  return 'bg-blue-500 ring-blue-100';
}

function statusPillClass(status: string): string {
  switch (status) {
    case 'success':
      return 'bg-emerald-100 text-emerald-700';
    case 'fail':
      return 'bg-rose-100 text-rose-700';
    case 'conflict':
      return 'bg-amber-100 text-amber-700';
    case 'not_eligible':
      return 'bg-gray-200 text-gray-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

export default function ToolTimeline({ events }: Props) {
  if (!events || events.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
        No audit events recorded for this call.
      </p>
    );
  }

  return (
    <ol className="relative space-y-5 border-l border-gray-200 pl-6">
      {events.map((event) => {
        const nextAction = getNextAction(event.metadata);
        const status = getStatus(event.metadata);

        return (
          <li key={event.id} className="relative">
            <span
              className={`absolute -left-[31px] mt-1.5 inline-block h-3 w-3 rounded-full ring-4 ${actionDotClass(event.action)}`}
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs text-gray-800">
                  {event.action}
                </code>
                {status && (
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusPillClass(status)}`}
                  >
                    {status}
                  </span>
                )}
              </div>

              <p className="text-xs text-gray-500">{formatTime(event.created_at)}</p>

              {nextAction && (
                <p className="mt-1 text-xs text-gray-700">
                  <span className="font-medium text-gray-500">next_action →</span>{' '}
                  <code className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs text-blue-700">
                    {nextAction}
                  </code>
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
