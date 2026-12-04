import type { SimulationRecord } from '../runtime/contracts';
import { transitionExecution } from '../domain/state-machine';

export const DEFAULT_WORKER_LEASE_TIMEOUT_MS = 60_000;

export function isWorkerLeaseStale(
  heartbeatAt: string | undefined,
  now = Date.now(),
  timeoutMs = DEFAULT_WORKER_LEASE_TIMEOUT_MS,
): boolean {
  if (!heartbeatAt) return true;

  const heartbeat = Date.parse(heartbeatAt);

  return !Number.isFinite(heartbeat) || now - heartbeat > timeoutMs;
}

export function createInterruptedExecutionRecord(
  record: SimulationRecord,
  completedAt: string,
): SimulationRecord {
  if (record.execution.status !== 'running') {
    throw new Error(
      `Only running executions can be recovered; received "${record.execution.status}".`,
    );
  }

  const event = {
    id: `${record.execution.id}:interrupted`,
    executionId: record.execution.id,
    sequence: record.events.length,
    timestamp: completedAt,
    type: 'error' as const,
    payload: {
      code: 'WORKER_INTERRUPTED',
      retryable: true,
      message: 'The browser worker stopped before the execution completed.',
    },
  };
  const recovered: SimulationRecord = {
    ...record,
    execution: {
      ...record.execution,
      status: transitionExecution(record.execution.status, 'failed'),
      completedAt,
    },
    events: [...record.events, event],
  };
  const { workerLease: _workerLease, ...withoutLease } = recovered;

  return withoutLease;
}

export function createWorkerFailureRecord(
  record: SimulationRecord,
  message: string,
  completedAt: string,
): SimulationRecord {
  if (record.execution.status !== 'running') {
    throw new Error(
      `Only running executions can be failed after a worker crash; received "${record.execution.status}".`,
    );
  }

  const event = {
    id: `${record.execution.id}:worker-error`,
    executionId: record.execution.id,
    sequence: record.events.length,
    timestamp: completedAt,
    type: 'error' as const,
    payload: {
      code: 'WORKER_EXECUTION_FAILED',
      retryable: true,
      message,
    },
  };
  const failed: SimulationRecord = {
    ...record,
    execution: {
      ...record.execution,
      status: transitionExecution(record.execution.status, 'failed'),
      completedAt,
    },
    events: [...record.events, event],
  };
  const { workerLease: _workerLease, ...withoutLease } = failed;

  return withoutLease;
}
