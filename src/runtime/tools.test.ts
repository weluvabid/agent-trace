import { describe, expect, it } from 'vitest';
import { SeededRandom } from './random';
import { executeSimulatedTool } from './tools';

describe('simulated tool registry', () => {
  it('executes deterministic tools using the supplied random source', () => {
    const first = executeSimulatedTool(
      'calculate_metric',
      { metric: 'conversion_rate' },
      new SeededRandom(7),
    );
    const second = executeSimulatedTool(
      'calculate_metric',
      { metric: 'conversion_rate' },
      new SeededRandom(7),
    );

    expect(first).toEqual(second);
    expect(first.output.value).toBeGreaterThan(0);
  });

  it('rejects unknown tools and invalid arguments', () => {
    const random = new SeededRandom(7);

    expect(() => executeSimulatedTool('delete_account', {}, random)).toThrow();
    expect(() => executeSimulatedTool('fetch_document', {}, random)).toThrow();
  });
});
