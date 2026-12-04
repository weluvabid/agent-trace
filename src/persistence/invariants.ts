import type { TraceEvent } from '../domain/model';

export function validateAppendOnlyEvents(
  executionId: string,
  previous: readonly TraceEvent[],
  next: readonly TraceEvent[],
): Error | undefined {
  if (next.length < previous.length) {
    return new Error('Execution events are append-only; records cannot remove events.');
  }

  const eventIds = new Set<string>();

  for (let index = 0; index < previous.length; index += 1) {
    const event = previous[index];

    if (JSON.stringify(event) !== JSON.stringify(next[index])) {
      return new Error('Execution events are append-only; existing events cannot be changed.');
    }

    if (event.executionId !== executionId || event.sequence !== index || eventIds.has(event.id)) {
      return new Error(
        'Persisted execution events violate identity, sequence, or uniqueness invariants.',
      );
    }

    eventIds.add(event.id);
  }

  for (let index = previous.length; index < next.length; index += 1) {
    const event = next[index];

    if (
      event.executionId !== executionId ||
      event.sequence !== index ||
      !event.id ||
      eventIds.has(event.id)
    ) {
      return new Error(
        'Appended execution events must have unique IDs and contiguous sequence numbers.',
      );
    }

    eventIds.add(event.id);
  }

  return undefined;
}
