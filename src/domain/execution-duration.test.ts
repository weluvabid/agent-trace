import { describe, expect, it } from 'vitest';
import { getActiveExecutionDuration } from './execution-duration';
import type { TraceEvent } from './model';

function event(type: TraceEvent['type'], timestamp: string, sequence: number): TraceEvent {
  return {
    id: `event-${sequence}`,
    executionId: 'ex_1',
    sequence,
    timestamp,
    type,
    payload: {},
  };
}

describe('getActiveExecutionDuration', () => {
  it('excludes approval waiting intervals', () => {
    const events = [
      event('approval_requested', '2026-12-05T10:02:00.000Z', 0),
      event('approval_resolved', '2026-12-05T10:12:00.000Z', 1),
    ];

    expect(
      getActiveExecutionDuration(
        '2026-12-05T10:00:00.000Z',
        '2026-12-05T10:14:00.000Z',
        events,
      ),
    ).toBe(240_000);
  });

  it('supports multiple approval intervals and an unresolved final interval', () => {
    const events = [
      event('approval_requested', '2026-12-05T10:01:00.000Z', 0),
      event('approval_resolved', '2026-12-05T10:03:00.000Z', 1),
      event('approval_requested', '2026-12-05T10:05:00.000Z', 2),
    ];

    expect(
      getActiveExecutionDuration(
        '2026-12-05T10:00:00.000Z',
        '2026-12-05T10:10:00.000Z',
        events,
      ),
    ).toBe(180_000);
  });

  it('returns undefined for incomplete or invalid executions', () => {
    expect(getActiveExecutionDuration('invalid', '2026-12-05T10:00:00.000Z', [])).toBeUndefined();
    expect(getActiveExecutionDuration('2026-12-05T10:00:00.000Z', undefined, [])).toBeUndefined();
  });
});
