import { describe, expect, it } from 'vitest';
import type { TraceEvent } from '../domain/model';
import { validateAppendOnlyEvents } from './invariants';

const firstEvent: TraceEvent = {
  id: 'event-1',
  executionId: 'execution-1',
  sequence: 0,
  timestamp: '2026-12-04T10:00:00.000Z',
  type: 'input',
  payload: { text: 'hello' },
};

describe('append-only persistence invariants', () => {
  it('accepts a contiguous append that preserves the existing prefix', () => {
    const secondEvent: TraceEvent = {
      ...firstEvent,
      id: 'event-2',
      sequence: 1,
      type: 'output',
    };

    expect(
      validateAppendOnlyEvents('execution-1', [firstEvent], [firstEvent, secondEvent]),
    ).toBeUndefined();
  });

  it('rejects edits, removals, foreign execution IDs, and sequence gaps', () => {
    expect(validateAppendOnlyEvents('execution-1', [firstEvent], [])).toBeInstanceOf(Error);
    expect(
      validateAppendOnlyEvents(
        'execution-1',
        [firstEvent],
        [{ ...firstEvent, payload: 'changed' }],
      ),
    ).toBeInstanceOf(Error);
    expect(
      validateAppendOnlyEvents('execution-1', [], [{ ...firstEvent, executionId: 'other' }]),
    ).toBeInstanceOf(Error);
    expect(
      validateAppendOnlyEvents('execution-1', [], [{ ...firstEvent, sequence: 2 }]),
    ).toBeInstanceOf(Error);
  });

  it('rejects duplicate event IDs within the appended trace', () => {
    const duplicate = { ...firstEvent, sequence: 1 };

    expect(
      validateAppendOnlyEvents('execution-1', [firstEvent], [firstEvent, duplicate]),
    ).toBeInstanceOf(Error);
  });
});
