import { describe, expect, it } from 'vitest';
import type { SimulationRecord } from '@/runtime/contracts';
import { buildExecutionGridRows } from './execution-grid';

function record(approved: boolean): SimulationRecord {
  return {
    execution: {
      id: 'execution-approval',
      agentVersionId: 'agent-v1',
      status: 'completed',
      startedAt: '2026-12-05T10:00:00.000Z',
      completedAt: '2026-12-05T10:00:02.000Z',
      isSimulated: true,
    },
    events: [
      {
        id: 'approval-requested',
        executionId: 'execution-approval',
        sequence: 0,
        timestamp: '2026-12-05T10:00:01.000Z',
        type: 'approval_requested',
        payload: { requestedAction: 'Issue refund' },
      },
      {
        id: 'approval-resolved',
        executionId: 'execution-approval',
        sequence: 1,
        timestamp: '2026-12-05T10:00:02.000Z',
        type: 'approval_resolved',
        payload: { approved, decision: approved ? 'approved' : 'rejected' },
      },
    ],
    seed: 1,
    algorithmVersion: '1.0.0',
    configHash: 'test',
  };
}

describe('execution grid outcomes', () => {
  it('distinguishes a rejected approval from a generic completed output', () => {
    expect(buildExecutionGridRows([record(false)])[0]?.outcome).toBe('Approval rejected');
  });

  it('keeps approved executions in the normal output path', () => {
    expect(buildExecutionGridRows([record(true)])[0]?.outcome).toBe('No output');
  });
});
