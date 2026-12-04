import type {
  ReconstructedTrace,
  TraceEvent,
  TraceGap,
  TraceIntegrityIssue,
} from '../domain/model';

export interface TraceInput {
  readonly events: readonly TraceEvent[];
  readonly expectedFirstSequence?: number;
  readonly expectedLastSequence?: number;
}

export function reconstructTrace(input: TraceInput): ReconstructedTrace {
  const bySequence = new Map<number, TraceEvent>();
  const byId = new Map<string, TraceEvent>();
  const issues: TraceIntegrityIssue[] = [];

  for (const event of input.events) {
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 0) {
      issues.push({
        code: 'invalid_sequence',
        eventId: event.id,
        detail: `Sequence must be a non-negative safe integer; received ${event.sequence}.`,
      });
      continue;
    }

    const existingById = byId.get(event.id);

    if (existingById) {
      const isSameDelivery =
        existingById.executionId === event.executionId &&
        existingById.sequence === event.sequence &&
        existingById.parentEventId === event.parentEventId &&
        existingById.timestamp === event.timestamp &&
        existingById.type === event.type &&
        existingById.durationMs === event.durationMs &&
        JSON.stringify(existingById.payload) === JSON.stringify(event.payload);

      if (!isSameDelivery) {
        issues.push({
          code: 'duplicate_event_id',
          eventId: event.id,
          detail:
            'The same event ID was received with conflicting content; the first event was preserved.',
        });
      }

      // Identical redelivery is idempotent; conflicting redelivery never overwrites the first event.
      continue;
    }

    byId.set(event.id, event);

    if (bySequence.has(event.sequence)) {
      issues.push({
        code: 'duplicate_sequence',
        eventId: event.id,
        detail: `Sequence ${event.sequence} is already occupied by another event.`,
      });
      continue;
    }

    bySequence.set(event.sequence, event);
  }

  const events = [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
  const gaps: TraceGap[] = [];
  const first = input.expectedFirstSequence ?? events[0]?.sequence;
  const last = input.expectedLastSequence ?? events.at(-1)?.sequence;

  if (first !== undefined && last !== undefined) {
    let gapStart: number | undefined;

    for (let sequence = first; sequence <= last; sequence += 1) {
      if (!bySequence.has(sequence) && gapStart === undefined) {
        gapStart = sequence;
      }

      if (bySequence.has(sequence) && gapStart !== undefined) {
        gaps.push({ fromSequence: gapStart, toSequence: sequence - 1 });
        gapStart = undefined;
      }
    }

    if (gapStart !== undefined) {
      gaps.push({ fromSequence: gapStart, toSequence: last });
    }
  }

  for (const event of events) {
    if (event.parentEventId && !byId.has(event.parentEventId)) {
      issues.push({
        code: 'missing_parent',
        eventId: event.id,
        detail: `Parent event "${event.parentEventId}" does not exist in this execution.`,
      });
    }

    if (Number.isNaN(Date.parse(event.timestamp))) {
      issues.push({
        code: 'invalid_timestamp',
        eventId: event.id,
        detail: `Timestamp "${event.timestamp}" is not a valid date.`,
      });
    }

    if (
      event.durationMs !== undefined &&
      (!Number.isFinite(event.durationMs) || event.durationMs < 0)
    ) {
      issues.push({
        code: 'invalid_duration',
        eventId: event.id,
        detail: `Duration must be a finite non-negative number; received ${event.durationMs}.`,
      });
    }
  }

  return { events, gaps, issues };
}
