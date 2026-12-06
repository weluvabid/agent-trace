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

  it('prioritizes cancellation over earlier tool errors', () => {
    const cancelled: SimulationRecord = {
      ...record(true),
      execution: {
        ...record(true).execution,
        status: 'cancelled',
        completedAt: '2026-12-05T10:00:03.000Z',
      },
      events: [
        {
          id: 'tool-error',
          executionId: 'execution-approval',
          sequence: 0,
          timestamp: '2026-12-05T10:00:01.000Z',
          type: 'error',
          payload: { code: 'TOOL_ERROR', retryable: true },
        },
        {
          id: 'page-unload-cancelled',
          executionId: 'execution-approval',
          sequence: 1,
          timestamp: '2026-12-05T10:00:03.000Z',
          type: 'error',
          payload: {
            code: 'SIMULATION_CANCELLED',
            retryable: false,
            message: 'Execution cancelled because the page was refreshed or closed.',
          },
        },
      ],
    };

    expect(buildExecutionGridRows([cancelled])[0]?.outcome).toBe(
      'Cancelled by page refresh or close',
    );
  });

  it('labels manual cancellation separately', () => {
    const cancelled: SimulationRecord = {
      ...record(true),
      execution: { ...record(true).execution, status: 'cancelled' },
      events: [
        {
          id: 'cancelled-by-user',
          executionId: 'execution-approval',
          sequence: 0,
          timestamp: '2026-12-05T10:00:03.000Z',
          type: 'error',
          payload: { code: 'SIMULATION_CANCELLED', retryable: false, source: 'workspace_stop' },
        },
      ],
    };

    expect(buildExecutionGridRows([cancelled])[0]?.outcome).toBe('Cancelled by user');
  });
});
