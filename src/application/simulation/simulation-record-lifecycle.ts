import { transitionExecution } from '../../domain/state-machine';
import type { TraceEvent } from '../../domain/model';
import type { SimulationRecord } from '../../runtime/contracts';

export function withWorkerLease(
  record: SimulationRecord,
  requestId: string | undefined,
  heartbeatAt: string,
): SimulationRecord {
  if (record.execution.status !== 'running' && record.execution.status !== 'waiting_approval') {
    const { workerLease: _workerLease, ...terminalRecord } = record;

    return terminalRecord;
  }

  return {
    ...record,
    workerLease: {
      requestId: requestId ?? 'unknown',
      heartbeatAt,
    },
  };
}

export function createInterruptedRecord(
  record: SimulationRecord,
  requestId: string,
  completedAt: string,
  outcome: 'failed' | 'cancelled',
  cause?: unknown,
): SimulationRecord | undefined {
  if (outcome === 'failed' && record.execution.status !== 'running') return undefined;

  if (
    outcome === 'cancelled' &&
    record.execution.status !== 'running' &&
    record.execution.status !== 'waiting_approval'
  ) {
    return undefined;
  }

  const event: TraceEvent = {
    id:
      outcome === 'failed'
        ? `${record.execution.id}:worker-error:${requestId}`
        : `${record.execution.id}:cancelled:${requestId}`,
    executionId: record.execution.id,
    sequence: record.events.length,
    timestamp: completedAt,
    type: 'error',
    payload:
      outcome === 'failed'
        ? {
            code: 'WORKER_EXECUTION_FAILED',
            retryable: true,
            message:
              cause instanceof Error ? cause.message : 'The simulation worker failed unexpectedly.',
          }
        : { code: 'SIMULATION_CANCELLED', retryable: false },
  };

  return {
    ...record,
    execution: {
      ...record.execution,
      status: transitionExecution(record.execution.status, outcome),
      completedAt,
    },
    events: [...record.events, event],
  };
}

export function createWorkspaceStopRecord(
  record: SimulationRecord,
  timestamp: string,
): SimulationRecord | undefined {
  if (record.execution.status !== 'waiting_approval') return undefined;

  const event: TraceEvent = {
    id: `${record.execution.id}:cancelled-by-user`,
    executionId: record.execution.id,
    sequence: record.events.length,
    timestamp,
    type: 'error',
    payload: { code: 'SIMULATION_CANCELLED', retryable: false, source: 'workspace_stop' },
  };

  return {
    ...record,
    execution: {
      ...record.execution,
      status: transitionExecution(record.execution.status, 'cancelled'),
      completedAt: timestamp,
    },
    events: [...record.events, event],
  };
}
