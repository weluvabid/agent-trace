import type { TraceEvent } from './model';

/** Returns active execution time, excluding every approval-wait interval. */
export function getActiveExecutionDuration(
  startedAt: string,
  completedAt: string | undefined,
  events: readonly TraceEvent[],
): number | undefined {
  if (!completedAt) return undefined;

  const started = Date.parse(startedAt);
  const completed = Date.parse(completedAt);

  if (!Number.isFinite(started) || !Number.isFinite(completed) || completed < started) {
    return undefined;
  }

  let waitingSince: number | undefined;
  let waitingMs = 0;

  for (const event of events) {
    const timestamp = Date.parse(event.timestamp);

    if (!Number.isFinite(timestamp) || timestamp < started || timestamp > completed) continue;

    if (event.type === 'approval_requested') {
      if (waitingSince === undefined) waitingSince = timestamp;

      continue;
    }

    if (event.type === 'approval_resolved' && waitingSince !== undefined) {
      waitingMs += Math.max(0, timestamp - waitingSince);
      waitingSince = undefined;
    }
  }

  if (waitingSince !== undefined) waitingMs += Math.max(0, completed - waitingSince);

  return Math.max(0, completed - started - waitingMs);
}
