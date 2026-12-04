import { describe, expect, it } from 'vitest';
import { traceBatchSchema } from './schemas';

describe('trace batch validation', () => {
  it('rejects events belonging to a different execution', () => {
    const result = traceBatchSchema.safeParse({
      executionId: 'ex_a',
      events: [
        {
          id: 'evt_1',
          executionId: 'ex_b',
          sequence: 0,
          timestamp: '2026-12-04T10:00:00Z',
          type: 'input',
          payload: {},
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('accepts a valid bounded trace batch', () => {
    const result = traceBatchSchema.safeParse({
      executionId: 'ex_a',
      events: [
        {
          id: 'evt_1',
          executionId: 'ex_a',
          sequence: 0,
          timestamp: '2026-12-04T10:00:00Z',
          type: 'input',
          payload: {},
        },
      ],
    });

    expect(result.success).toBe(true);
  });
});
