import { describe, expect, it } from 'vitest';
import type { SimulationRecord } from '../runtime/contracts';
import {
  createInterruptedExecutionRecord,
  createWorkerFailureRecord,
  isWorkerLeaseStale,
} from './recovery';

const runningRecord: SimulationRecord = {
  execution: {
    id: 'execution-1',
    agentVersionId: 'agent-v1',
    status: 'running',
    startedAt: '2026-12-04T10:00:00.000Z',
    isSimulated: true,
  },
  events: [],
  seed: 42,
  algorithmVersion: '1.0.0',
  configHash: 'config-hash',
  workerLease: { requestId: 'request-1', heartbeatAt: '2026-12-04T10:00:10.000Z' },
};

describe('worker lease recovery', () => {
  it('treats missing or invalid leases as stale', () => {
    expect(isWorkerLeaseStale(undefined, Date.now())).toBe(true);
    expect(isWorkerLeaseStale('not-a-date', Date.now())).toBe(true);
  });

  it('keeps a fresh lease active and expires an old lease', () => {
    const now = Date.parse('2026-12-04T10:00:40.000Z');

    expect(isWorkerLeaseStale('2026-12-04T10:00:20.000Z', now, 30_000)).toBe(false);
    expect(isWorkerLeaseStale('2026-12-04T10:00:00.000Z', now, 30_000)).toBe(true);
  });

  it('converts an interrupted running execution to failed and appends evidence', () => {
    const recovered = createInterruptedExecutionRecord(runningRecord, '2026-12-04T10:01:00.000Z');

    expect(recovered.execution.status).toBe('failed');
    expect(recovered.execution.completedAt).toBe('2026-12-04T10:01:00.000Z');
    expect(recovered.events).toHaveLength(1);
    expect(recovered.events[0]).toMatchObject({
      id: 'execution-1:interrupted',
      sequence: 0,
      type: 'error',
      payload: { code: 'WORKER_INTERRUPTED', retryable: true },
    });
    expect(recovered.workerLease).toBeUndefined();
  });

  it('finalises a known running execution immediately after a worker failure', () => {
    const failed = createWorkerFailureRecord(
      runningRecord,
      'Worker terminated unexpectedly.',
      '2026-12-04T10:01:00.000Z',
    );

    expect(failed.execution.status).toBe('failed');
    expect(failed.execution.completedAt).toBe('2026-12-04T10:01:00.000Z');
    expect(failed.events).toHaveLength(1);
    expect(failed.events[0]).toMatchObject({
      id: 'execution-1:worker-error',
      sequence: 0,
      type: 'error',
      payload: {
        code: 'WORKER_EXECUTION_FAILED',
        retryable: true,
        message: 'Worker terminated unexpectedly.',
      },
    });
    expect(failed.workerLease).toBeUndefined();
  });

  it('does not apply worker-failure finalisation to an already terminal execution', () => {
    expect(() =>
      createWorkerFailureRecord(
        {
          ...runningRecord,
          execution: { ...runningRecord.execution, status: 'failed' },
        },
        'Worker terminated unexpectedly.',
        '2026-12-04T10:01:00.000Z',
      ),
    ).toThrow(/Only running executions/);
  });

  it('does not recover terminal or approval-waiting executions', () => {
    expect(() =>
      createInterruptedExecutionRecord(
        {
          ...runningRecord,
          execution: { ...runningRecord.execution, status: 'completed' },
        },
        '2026-12-04T10:01:00.000Z',
      ),
    ).toThrow(/Only running executions/);
    expect(() =>
      createInterruptedExecutionRecord(
        {
          ...runningRecord,
          execution: { ...runningRecord.execution, status: 'waiting_approval' },
        },
        '2026-12-04T10:01:00.000Z',
      ),
    ).toThrow(/Only running executions/);
  });
});
