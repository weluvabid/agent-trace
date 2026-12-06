import { describe, expect, it } from 'vitest';
import type { SimulationRecord } from '../../runtime/contracts';
import {
  createInterruptedRecord,
  createWorkspaceStopRecord,
  withWorkerLease,
} from './simulation-record-lifecycle';

function createRecord(
  status: SimulationRecord['execution']['status'] = 'running',
): SimulationRecord {
  return {
    execution: {
      id: 'execution-1',
      agentVersionId: 'agent_local_simulation_v1_1',
      status,
      startedAt: '2026-12-06T00:00:00.000Z',
      isSimulated: true,
    },
    events: [],
    seed: 42,
    algorithmVersion: '1.1.0',
    configHash: 'config-hash',
  };
}

describe('simulation record lifecycle', () => {
  it('adds a worker lease only to active records', () => {
    const active = withWorkerLease(createRecord(), 'request-1', '2026-12-06T00:00:01.000Z');
    const terminal = withWorkerLease(
      { ...createRecord('completed'), workerLease: { requestId: 'old', heartbeatAt: 'old' } },
      'request-1',
      '2026-12-06T00:00:01.000Z',
    );

    expect(active.workerLease).toEqual({
      requestId: 'request-1',
      heartbeatAt: '2026-12-06T00:00:01.000Z',
    });
    expect(terminal).not.toHaveProperty('workerLease');
  });

  it('creates a failed record with a retryable worker error', () => {
    const failed = createInterruptedRecord(
      createRecord(),
      'request-1',
      '2026-12-06T00:00:02.000Z',
      'failed',
      new Error('worker crashed'),
    );

    expect(failed?.execution.status).toBe('failed');
    expect(failed?.execution.completedAt).toBe('2026-12-06T00:00:02.000Z');
    expect(failed?.events[0]?.payload).toMatchObject({
      code: 'WORKER_EXECUTION_FAILED',
      retryable: true,
      message: 'worker crashed',
    });
  });

  it('cancels running and approval-waiting records but ignores terminal records', () => {
    const running = createInterruptedRecord(
      createRecord(),
      'request-1',
      '2026-12-06T00:00:02.000Z',
      'cancelled',
    );
    const waiting = createInterruptedRecord(
      createRecord('waiting_approval'),
      'request-1',
      '2026-12-06T00:00:02.000Z',
      'cancelled',
    );
    const terminal = createInterruptedRecord(
      createRecord('completed'),
      'request-1',
      '2026-12-06T00:00:02.000Z',
      'cancelled',
    );

    expect(running?.execution.status).toBe('cancelled');
    expect(waiting?.execution.status).toBe('cancelled');
    expect(terminal).toBeUndefined();
  });

  it('only creates workspace-stop cancellation for approval-waiting records', () => {
    const cancelled = createWorkspaceStopRecord(
      createRecord('waiting_approval'),
      '2026-12-06T00:00:02.000Z',
    );
    const running = createWorkspaceStopRecord(createRecord(), '2026-12-06T00:00:02.000Z');

    expect(cancelled?.execution.status).toBe('cancelled');
    expect(cancelled?.events[0]?.payload).toMatchObject({ source: 'workspace_stop' });
    expect(running).toBeUndefined();
  });
});
