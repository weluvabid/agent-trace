import { describe, expect, it } from 'vitest';
import type { SimulationRecord } from '../runtime/contracts';
import { searchExecution } from './execution-filters';

const record: SimulationRecord = {
  execution: {
    id: 'exec_001',
    agentVersionId: 'research-agent@1.2.0',
    status: 'failed',
    startedAt: '2026-12-04T10:00:00.000Z',
    completedAt: '2026-12-04T10:00:02.000Z',
    isSimulated: true,
  },
  events: [
    {
      id: 'event_1',
      executionId: 'exec_001',
      sequence: 1,
      timestamp: '2026-12-04T10:00:00.000Z',
      type: 'tool_call',
      payload: { tool: 'search_knowledge_base' },
    },
    {
      id: 'event_2',
      executionId: 'exec_001',
      sequence: 2,
      timestamp: '2026-12-04T10:00:01.000Z',
      type: 'error',
      payload: { message: 'Provider timeout' },
    },
  ],
  seed: 48291,
  algorithmVersion: '1.0.0',
  configHash: 'test-config',
};

describe('execution explorer search', () => {
  it('searches execution IDs, event types and serialized payloads', () => {
    expect(searchExecution(record, 'exec_001')).toBe(true);
    expect(searchExecution(record, 'error')).toBe(true);
    expect(searchExecution(record, 'Provider timeout')).toBe(true);
    expect(searchExecution(record, 'missing-value')).toBe(false);
  });

  it('treats an empty query as a match', () => {
    expect(searchExecution(record, '   ')).toBe(true);
  });
});
