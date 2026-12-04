import { describe, expect, it } from 'vitest';
import { compareEvaluations, compareTraces } from './compare';
import type { EvaluationResult, TraceEvent } from '../domain/model';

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

const evaluation = (executionId: string, passed: readonly boolean[]): EvaluationResult => ({
  id: `${executionId}:suite:v1`,
  executionId,
  suiteId: 'suite',
  suiteVersion: 1,
  evaluatedAt: '2026-12-04T10:00:00Z',
  passed: passed.every(Boolean),
  assertions: passed.map((value) => ({
    assertion: { type: 'required_event', event: 'output' },
    passed: value,
    expected: 'output',
    actual: value ? 'Present' : 'Missing',
  })),
});

describe('trace comparison', () => {
  it('reports multiset changes rather than hiding repeated calls', () => {
    const baseline = [event('a', 0, 'input'), event('b', 1, 'tool_call', 'search')];
    const candidate = [
      event('a2', 0, 'input'),
      event('b2', 1, 'tool_call', 'search'),
      event('c', 2, 'tool_call', 'search'),
      event('d', 3, 'tool_call', 'fetch'),
    ];
    const result = compareTraces(baseline, candidate, 1000, 1300);

    expect(result.toolCallChanges).toEqual([
      { value: 'fetch', baseline: 0, candidate: 1, delta: 1 },
      { value: 'search', baseline: 1, candidate: 2, delta: 1 },
    ]);
    expect(result.durationDeltaMs).toBe(300);
    expect(result.durationDeltaPercent).toBeCloseTo(30);
    expect(result.eventTypeChanges).toEqual([
      { value: 'tool_call', baseline: 1, candidate: 3, delta: 2 },
    ]);
  });

  it('represents percentage change as undefined when baseline duration is zero', () => {
    const result = compareTraces([], [], 0, 10);

    expect(result.durationDeltaPercent).toBeNull();
  });

  it('rejects invalid duration input', () => {
    expect(() => compareTraces([], [], -1, 10)).toThrow(RangeError);
  });
});

describe('evaluation comparison', () => {
  it('classifies regressions, improvements and unchanged assertions', () => {
    const result = compareEvaluations(
      evaluation('baseline', [true, false, true]),
      evaluation('candidate', [false, true, true]),
    );

    expect(result.regressed.map((item) => item.index)).toEqual([0]);
    expect(result.improved.map((item) => item.index)).toEqual([1]);
    expect(result.unchanged.map((item) => item.index)).toEqual([2]);
    expect(result.passRateDeltaPercentagePoints).toBe(0);
  });

  it('rejects comparisons across different suite versions', () => {
    const baseline = evaluation('baseline', [true]);
    const candidate = { ...evaluation('candidate', [true]), suiteVersion: 2 };

    expect(() => compareEvaluations(baseline, candidate)).toThrow('same evaluation suite version');
  });
});
