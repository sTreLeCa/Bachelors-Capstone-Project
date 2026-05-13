// Shared helpers used by get-availability and book-appointment (conflict re-query).

export function parseOffsetMinutes(iso: string): number {
  const m = iso.match(/([+-])(\d{2}):(\d{2})$/);
  if (!m) return 0;
  return (m[1] === '+' ? 1 : -1) * (parseInt(m[2]) * 60 + parseInt(m[3]));
}

export function msToLocalDate(ms: number, offsetMin: number): string {
  return new Date(ms + offsetMin * 60_000).toISOString().slice(0, 10);
}

export function localDatesInRange(startMs: number, endMs: number, offsetMin: number): string[] {
  const first = msToLocalDate(startMs, offsetMin);
  const last = msToLocalDate(endMs, offsetMin);
  const dates: string[] = [];
  let cursor = new Date(`${first}T00:00:00Z`);
  const stop = new Date(`${last}T00:00:00Z`);
  while (cursor.getTime() <= stop.getTime()) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor = new Date(cursor.getTime() + 86_400_000);
  }
  return dates;
}

export function localTimeToUtcMs(date: string, hhmm: string, offsetMin: number): number {
  return new Date(`${date}T${hhmm.slice(0, 5)}:00Z`).getTime() - offsetMin * 60_000;
}

export function subtractBusy(
  open: number,
  close: number,
  busy: [number, number][],
): [number, number][] {
  const sorted = busy.filter(([s, e]) => s < close && e > open).sort(([a], [b]) => a - b);
  const free: [number, number][] = [];
  let cursor = open;
  for (const [bs, be] of sorted) {
    const freeEnd = Math.max(bs, open);
    if (freeEnd > cursor) free.push([cursor, freeEnd]);
    cursor = Math.max(cursor, Math.min(be, close));
  }
  if (cursor < close) free.push([cursor, close]);
  return free;
}

export function sliceSlots(
  intervals: [number, number][],
  durationMs: number,
): { start: string; end: string }[] {
  const slots: { start: string; end: string }[] = [];
  for (const [open, close] of intervals) {
    let t = open;
    while (t + durationMs <= close) {
      slots.push({ start: new Date(t).toISOString(), end: new Date(t + durationMs).toISOString() });
      t += durationMs;
    }
  }
  return slots;
}
