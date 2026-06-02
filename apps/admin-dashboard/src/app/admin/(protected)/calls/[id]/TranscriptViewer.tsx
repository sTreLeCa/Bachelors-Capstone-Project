'use client';

type SpeakerTurn = { role: string; text: string };

type Props = {
  speakerTurns: SpeakerTurn[];
  transcriptText?: string | null;
};

const AGENT_ROLES = new Set(['agent', 'ai_agent', 'assistant', 'ai', 'bot', 'system']);

function isAgent(role: string): boolean {
  return AGENT_ROLES.has(role.toLowerCase());
}

function labelFor(role: string): string {
  if (isAgent(role)) return 'Agent';
  if (!role) return 'Customer';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export default function TranscriptViewer({ speakerTurns, transcriptText }: Props) {
  if (!speakerTurns || speakerTurns.length === 0) {
    if (transcriptText) {
      return (
        <pre className="whitespace-pre-wrap rounded-md border border-gray-200 bg-gray-50 p-4 text-sm leading-relaxed text-gray-800">
          {transcriptText}
        </pre>
      );
    }
    return (
      <p className="rounded-md border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
        No transcript available for this call.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {speakerTurns.map((turn, idx) => {
        const agent = isAgent(turn.role);
        const bubbleClass = agent ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-900';
        const containerJustify = agent ? 'justify-end' : 'justify-start';
        const metaAlignment = agent ? 'text-right' : 'text-left';

        return (
          <div key={`${idx}-${turn.role}`} className={`flex w-full ${containerJustify}`}>
            <div className="flex max-w-[80%] flex-col">
              <span
                className={`mb-1 text-xs font-medium uppercase tracking-wide text-gray-500 ${metaAlignment}`}
              >
                {labelFor(turn.role)}
              </span>
              <div className={`rounded-2xl px-4 py-2.5 text-sm shadow-sm ${bubbleClass}`}>
                <p className="whitespace-pre-wrap leading-relaxed">{turn.text}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
