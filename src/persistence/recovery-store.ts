import type { TraceEvent } from '../domain/model';
import { transitionExecution } from '../domain/state-machine';
import {
  createInterruptedExecutionRecord,
  createWorkerFailureRecord,
  isWorkerLeaseStale,
} from './recovery';
import { tryWithExecutionLock } from './ownership';
import type { SimulationRecord } from '../runtime/contracts';
import { getWorkspaceDatabase, type SimulationRequestRecord } from './database-config';
import {
  EXECUTIONS,
  TRACE_EVENTS,
  SIMULATION_REQUESTS,
  eventKey,
  persistedEvent,
  withTransaction,
} from './database-transaction';

/**
 * Immediately finalises a known running execution after its owning worker exits.
 * The exclusive lock prevents racing a worker that is still making progress.
 */
export async function failRunningExecutionAfterWorkerCrash(
  executionId: string,
  message: string,
  now = Date.now(),
): Promise<boolean> {
  return tryWithExecutionLock(executionId, async () => {
    const database = await getWorkspaceDatabase();
    const transaction = database.transaction(
      [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS],
      'readwrite',
      { durability: 'strict' },
    );

    return withTransaction(transaction, async () => {
      const executionStore = transaction.objectStore(EXECUTIONS);
      const eventStore = transaction.objectStore(TRACE_EVENTS);
      const current = await executionStore.get(executionId);

      if (!current || current.execution.status !== 'running') return false;

      const failed = createWorkerFailureRecord(current, message, new Date(now).toISOString());
      const event = failed.events[failed.events.length - 1];

      await executionStore.put(failed);

      if (!(await eventStore.get(eventKey(event)))) {
        await eventStore.add(persistedEvent(event));
      }

      const requestId = current.workerLease?.requestId;

      if (requestId) {
        const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
        const requestRecord = await requestStore.get(requestId);

        if (requestRecord?.status === 'running') {
          await requestStore.put({
            ...requestRecord,
            status: 'failed',
            updatedAt: new Date(now).toISOString(),
            error: message,
          } satisfies SimulationRequestRecord);
        }
      }

      return true;
    });
  });
}

/**
 * Cancels executions explicitly recorded by pagehide after the user confirmed
 * leaving the page. The unload marker is written synchronously to localStorage;
 * this transaction performs the durable IndexedDB update on the next load.
 */
export async function cancelExecutionsAfterPageUnload(
  executionIds: readonly string[],
  now = new Date().toISOString(),
): Promise<{ readonly cancelledIds: readonly string[]; readonly pendingIds: readonly string[] }> {
  const cancelledIds: string[] = [];
  const pendingIds: string[] = [];

  for (const executionId of new Set(executionIds)) {
    let wasCancelled = false;
    const acquired = await tryWithExecutionLock(executionId, async () => {
      const database = await getWorkspaceDatabase();
      const transaction = database.transaction(
        [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS],
        'readwrite',
        { durability: 'strict' },
      );

      return withTransaction(transaction, async () => {
        const executionStore = transaction.objectStore(EXECUTIONS);
        const eventStore = transaction.objectStore(TRACE_EVENTS);
        const current = await executionStore.get(executionId);

        if (
          !current ||
          (current.execution.status !== 'running' &&
            current.execution.status !== 'waiting_approval')
        ) {
          return true;
        }

        const event: TraceEvent = {
          id: `${executionId}:cancelled-on-page-unload`,
          executionId,
          sequence: current.events.length,
          timestamp: now,
          type: 'error',
          payload: {
            code: 'SIMULATION_CANCELLED',
            retryable: false,
            message: 'Execution cancelled because the page was refreshed or closed.',
          },
        };
        const { workerLease: _workerLease, ...recordWithoutLease } = current;
        const cancelled: SimulationRecord = {
          ...recordWithoutLease,
          execution: {
            ...current.execution,
            status: transitionExecution(current.execution.status, 'cancelled'),
            completedAt: now,
          },
          events: [...current.events, event],
        };

        await executionStore.put(cancelled);

        if (!(await eventStore.get(eventKey(event)))) {
          await eventStore.add(persistedEvent(event));
        }

        const requestId = current.workerLease?.requestId;

        if (requestId) {
          const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
          const request = await requestStore.get(requestId);

          if (request?.status === 'running') {
            await requestStore.put({
              ...request,
              status: 'failed',
              updatedAt: now,
              error: 'Execution cancelled because the page was refreshed or closed.',
            } satisfies SimulationRequestRecord);
          }
        }

        wasCancelled = true;

        return true;
      });
    });

    if (!acquired) pendingIds.push(executionId);
    else if (wasCancelled) cancelledIds.push(executionId);
  }

  return { cancelledIds, pendingIds };
}

/**
 * Marks executions left running by a terminated browser worker as failed.
 * Web Locks prevent a suspended-but-live worker from being mistaken for a dead
 * one. Timestamp leases remain the fallback when Web Locks are unavailable.
 */
export async function recoverStaleExecutions(
  now = Date.now(),
  leaseTimeoutMs = 60_000,
): Promise<number> {
  const database = await getWorkspaceDatabase();
  const readTransaction = database.transaction(EXECUTIONS, 'readonly');
  const records = await withTransaction(readTransaction, () => readTransaction.store.getAll());

  records.sort(
    (left, right) => Date.parse(right.execution.startedAt) - Date.parse(left.execution.startedAt),
  );
  let recovered = 0;

  for (const candidate of records) {
    if (
      candidate.execution.status !== 'running' ||
      !isWorkerLeaseStale(candidate.workerLease?.heartbeatAt, now, leaseTimeoutMs)
    ) {
      continue;
    }

    const didRecover = await tryWithExecutionLock(candidate.execution.id, async () => {
      const database = await getWorkspaceDatabase();
      const transaction = database.transaction(
        [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS],
        'readwrite',
        { durability: 'strict' },
      );

      return withTransaction(transaction, async () => {
        const executionStore = transaction.objectStore(EXECUTIONS);
        const eventStore = transaction.objectStore(TRACE_EVENTS);
        const current = await executionStore.get(candidate.execution.id);

        if (
          !current ||
          current.execution.status !== 'running' ||
          !isWorkerLeaseStale(current.workerLease?.heartbeatAt, now, leaseTimeoutMs)
        ) {
          return false;
        }

        const failed = createInterruptedExecutionRecord(current, new Date(now).toISOString());
        const event = failed.events[failed.events.length - 1];

        await executionStore.put(failed);

        if (!(await eventStore.get(eventKey(event)))) {
          await eventStore.add(persistedEvent(event));
        }

        const requestId = current.workerLease?.requestId;

        if (requestId) {
          const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
          const requestRecord = await requestStore.get(requestId);

          if (requestRecord?.status === 'running') {
            await requestStore.put({
              ...requestRecord,
              status: 'failed',
              updatedAt: new Date(now).toISOString(),
              error: 'Execution recovered after its worker stopped.',
            } satisfies SimulationRequestRecord);
          }
        }

        return true;
      });
    });

    if (didRecover) recovered += 1;
  }

  return recovered;
}
