import { describe, expect, it } from 'vitest';
import { reconstructTrace } from './reconstruct';
import type { TraceEvent } from '../domain/model';

const event = (id: string, sequence: number, parentEventId?: string): TraceEvent => ({
  id,
  executionId: 'ex_test',
  sequence,
  timestamp: '2026-12-04T10:00:00.000Z',
  type: 'planning',
  payload: {},
  ...(parentEventId ? { parentEventId } : {}),
});

describe('trace reconstruction', () => {
  it('orders by source sequence rather than arrival order', () => {
    const result = reconstructTrace({ events: [event('b', 1), event('a', 0)] });

    expect(result.events.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('detects missing sequence ranges', () => {
    const result = reconstructTrace({
      events: [event('a', 1), event('d', 4)],
      expectedFirstSequence: 0,
      expectedLastSequence: 5,
    });

    expect(result.gaps).toEqual([
      { fromSequence: 0, toSequence: 0 },
      { fromSequence: 2, toSequence: 3 },
      { fromSequence: 5, toSequence: 5 },
    ]);
  });

  it('deduplicates repeated event delivery by event id', () => {
    const result = reconstructTrace({ events: [event('a', 0), event('a', 0)] });

    expect(result.events).toHaveLength(1);
  });

  it('preserves the first event when a duplicate ID has conflicting content', () => {
    const result = reconstructTrace({
      events: [event('same', 0), { ...event('same', 0), payload: { changed: true } }],
    });

    expect(result.events).toHaveLength(1);
    expect(result.issues.some((issue) => issue.code === 'duplicate_event_id')).toBe(true);
  });

  it('flags invalid sequence values', () => {
    const result = reconstructTrace({ events: [event('bad', -1)] });

    expect(result.issues.some((issue) => issue.code === 'invalid_sequence')).toBe(true);
  });

  it('flags missing parent references', () => {
    const result = reconstructTrace({ events: [event('child', 1, 'missing')] });

    expect(result.issues.some((issue) => issue.code === 'missing_parent')).toBe(true);
  });
});
