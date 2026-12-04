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
