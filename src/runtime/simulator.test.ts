import { describe, expect, it } from 'vitest';
import { DEFAULT_SIMULATION_CONFIG } from './contracts';
import { SeededRandom } from './random';
import { simulateExecution } from './simulator';

describe('seeded simulation', () => {
  it('reproduces the same logical trace for the same seed and config', () => {
    const first = simulateExecution('Research refund policy', DEFAULT_SIMULATION_CONFIG, 0);
    const second = simulateExecution('Research refund policy', DEFAULT_SIMULATION_CONFIG, 0);

    expect(first.events.map(({ type, payload }) => ({ type, payload }))).toEqual(
      second.events.map(({ type, payload }) => ({ type, payload })),
    );
  });

  it('generates different stochastic outcomes for different seeds', () => {
    const first = simulateExecution(
      'Research refund policy',
      { ...DEFAULT_SIMULATION_CONFIG, seed: 11 },
      0,
    );
    const second = simulateExecution(
      'Research refund policy',
      { ...DEFAULT_SIMULATION_CONFIG, seed: 12 },
      0,
    );

    expect(first.execution.id).not.toBe(second.execution.id);
  });

  it('calculates account eligibility from the shared scenario fixture', () => {
    const config = {
      ...DEFAULT_SIMULATION_CONFIG,
      behaviour: {
        ...DEFAULT_SIMULATION_CONFIG.behaviour,
        toolFailureProbability: 0,
        approvalProbability: 0,
      },
    };
    const record = simulateExecution('Calculate the account eligibility metric.', config, 0);
    const metricResult = record.events.find(
      (event) =>
        event.type === 'tool_result' &&
        typeof event.payload === 'object' &&
        event.payload !== null &&
        'metric' in event.payload &&
        event.payload.metric === 'account_eligibility',
    );
    const output = record.events.find((event) => event.type === 'output');

    expect(metricResult?.payload).toMatchObject({
      metric: 'account_eligibility',
      value: 82.22,
      numerator: 13_632,
      denominator: 16_580,
      sampleSize: 12,
    });
    expect(output?.payload).toMatchObject({
      text: expect.stringContaining('account eligibility rate is 82.22%'),
    });
  });

  it('uses a deterministic PRNG sequence', () => {
    const first = new SeededRandom(42);
    const second = new SeededRandom(42);

    expect([first.next(), first.next(), first.next()]).toEqual([
      second.next(),
      second.next(),
      second.next(),
    ]);
  });

  it('rejects invalid configuration', () => {
    expect(() =>
      simulateExecution('test', {
        ...DEFAULT_SIMULATION_CONFIG,
        behaviour: { ...DEFAULT_SIMULATION_CONFIG.behaviour, toolFailureProbability: 2 },
      }),
    ).toThrow();
  });
});
