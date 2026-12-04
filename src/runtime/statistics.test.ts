import { describe, expect, it } from 'vitest';
import { analysePopulation, percentile, wilsonInterval } from './statistics';

describe('population statistics', () => {
  it('calculates median and tail percentiles without mutating input', () => {
    const values = [10, 30, 20];

    expect(percentile(values, 0.5)).toBe(20);
    expect(percentile(values, 0.95)).toBe(29);
    expect(values).toEqual([10, 30, 20]);
  });

  it('calculates rates and duration summaries', () => {
    const result = analysePopulation([
      {
        execution: {
          status: 'completed',
          startedAt: '2026-01-01T00:00:00Z',
          completedAt: '2026-01-01T00:00:01Z',
        },
      },
      {
        execution: {
          status: 'failed',
          startedAt: '2026-01-01T00:00:00Z',
          completedAt: '2026-01-01T00:00:02Z',
        },
      },
    ]);

    expect(result.completionRate).toBe(0.5);
    expect(result.failureRate).toBe(0.5);
    expect(result.medianDurationMs).toBe(1500);
    expect(result.meanDurationMs).toBe(1500);
  });

  it('excludes non-terminal executions from duration summaries', () => {
    const result = analysePopulation([
      {
        execution: {
          status: 'completed',
          startedAt: '2026-01-01T00:00:00Z',
          completedAt: '2026-01-01T00:00:01Z',
        },
      },
      { execution: { status: 'waiting_approval', startedAt: '2026-01-01T00:00:00Z' } },
      { execution: { status: 'running', startedAt: '2026-01-01T00:00:00Z' } },
    ]);

    expect(result.medianDurationMs).toBe(1000);
    expect(result.meanDurationMs).toBe(1000);
  });

  it('returns a bounded Wilson interval', () => {
    const [lower, upper] = wilsonInterval(8, 100);

    expect(lower).toBeGreaterThan(0);
    expect(upper).toBeLessThan(1);
    expect(lower).toBeLessThan(upper);
  });
});
