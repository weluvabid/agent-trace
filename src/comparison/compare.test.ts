import { describe, expect, it } from 'vitest';
import { compareTraces } from './compare';
import type { TraceEvent } from '../domain/model';

const event = (
  id: string,
  sequence: number,
  type: TraceEvent['type'],
  tool?: string,
): TraceEvent => ({
  id,
  executionId: 'ex',
  sequence,
  timestamp: '2026-12-04T10:00:00Z',
  type,
  payload: tool ? { tool } : {},
});

describe('trace comparison', () => {
  it('separates structural event and tool changes from duration changes', () => {
    const baseline = [event('a', 0, 'input'), event('b', 1, 'tool_call', 'search')];
    const candidate = [
      event('a2', 0, 'input'),
      event('b2', 1, 'tool_call', 'search'),
      event('c', 2, 'tool_call', 'fetch'),
    ];
    const result = compareTraces(baseline, candidate, 1000, 1300);

    expect(result.toolCallsAdded).toEqual(['fetch']);
    expect(result.durationDeltaMs).toBe(300);
    expect(result.addedEventTypes).toEqual([]);
  });
});
