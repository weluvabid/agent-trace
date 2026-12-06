import type { TraceEvent } from '../domain/model';
import { canTransitionExecution, transitionExecution } from '../domain/state-machine';
import {
  createInterruptedExecutionRecord,
  createWorkerFailureRecord,
  isWorkerLeaseStale,
} from './recovery';
import { tryWithExecutionLock } from './ownership';
import { validateAppendOnlyEvents } from './invariants';
import type { SimulationRecord } from '../runtime/contracts';
import { getWorkspaceDatabase, type SimulationRequestRecord } from './database-config';

export type { SimulationRequestRecord } from './database-config';

const EXECUTIONS = 'executions';
const TRACE_EVENTS = 'traceEvents';
const SIMULATION_REQUESTS = 'simulationRequests';

type ExecutionTransactionStore = 'executions' | 'traceEvents' | 'simulationRequests';

interface TransactionHandle {
  readonly done: Promise<void>;
  abort(): void;
}

async function withTransaction<T>(
  transaction: TransactionHandle,
  operation: () => Promise<T>,
): Promise<T> {
  const completion = transaction.done;

  try {
    const result = await operation();

    await completion;

    return result;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // The transaction may already have completed or aborted.
    }

    await completion.catch(() => undefined);
    throw error;
  }
}

function abortWithError(transaction: TransactionHandle, error: Error): never {
  transaction.abort();
  throw error;
}

function eventKey(event: TraceEvent): string {
  return `${event.executionId}:${event.sequence.toString().padStart(12, '0')}`;
}

function persistedEvent(event: TraceEvent) {
  return {
    key: eventKey(event),
    eventId: event.id,
    executionId: event.executionId,
    event,
  };
}

export async function claimSimulationRequest(
  requestId: string,
  now = new Date().toISOString(),
): Promise<{ readonly claimed: boolean; readonly existing?: SimulationRequestRecord }> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(SIMULATION_REQUESTS, 'readwrite', {
    durability: 'strict',
  });

  return withTransaction(transaction, async () => {
    const store = transaction.objectStore(SIMULATION_REQUESTS);
    const existing = await store.get(requestId);

    if (existing) return { claimed: false, existing };

    await store.add({
      id: requestId,
      status: 'running',
      executionIds: [],
      createdAt: now,
      updatedAt: now,
    } satisfies SimulationRequestRecord);

    return { claimed: true, existing };
  });
}

export async function finishSimulationRequest(
  requestId: string,
  status: 'completed' | 'failed',
  error?: string,
  now = new Date().toISOString(),
): Promise<void> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(SIMULATION_REQUESTS, 'readwrite', {
    durability: 'strict',
  });

  await withTransaction(transaction, async () => {
    const store = transaction.objectStore(SIMULATION_REQUESTS);
    const current = await store.get(requestId);

    if (!current) {
      abortWithError(transaction, new Error(`Simulation request "${requestId}" was not claimed.`));
    }

    if (current.status !== 'running') return;

    await store.put({
      ...current,
      status,
      updatedAt: now,
      ...(error ? { error } : {}),
    } satisfies SimulationRequestRecord);
  });
}

export async function saveSimulationRecord(
  record: SimulationRecord,
  requestId?: string,
): Promise<void> {
  const eventInvariantError = validateAppendOnlyEvents(record.execution.id, [], record.events);

  if (eventInvariantError) throw eventInvariantError;

  const database = await getWorkspaceDatabase();
  const stores: ExecutionTransactionStore[] = requestId
    ? [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS]
    : [EXECUTIONS, TRACE_EVENTS];
  const transaction = database.transaction(stores, 'readwrite', { durability: 'strict' });

  await withTransaction(transaction, async () => {
    const executionStore = transaction.objectStore(EXECUTIONS);
    const eventStore = transaction.objectStore(TRACE_EVENTS);

    await Promise.all([
      executionStore.add(record),
      ...record.events.map((event) => eventStore.add(persistedEvent(event))),
    ]);

    if (requestId) {
      const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
      const current = await requestStore.get(requestId);

      if (!current || current.status !== 'running') {
        abortWithError(transaction, new Error(`Simulation request "${requestId}" is not running.`));
      }

      await requestStore.put({
        ...current,
        executionIds: current.executionIds.includes(record.execution.id)
          ? current.executionIds
          : [...current.executionIds, record.execution.id],
        updatedAt: new Date().toISOString(),
      } satisfies SimulationRequestRecord);
    }
  });
}

export async function listSimulationRecords(): Promise<SimulationRecord[]> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(EXECUTIONS, 'readonly');

  return withTransaction(transaction, async () => {
    const records = await transaction.store.getAll();

    return records.sort(
      (left, right) => Date.parse(right.execution.startedAt) - Date.parse(left.execution.startedAt),
    );
  });
}

export async function getSimulationRecord(
  executionId: string,
): Promise<SimulationRecord | undefined> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(EXECUTIONS, 'readonly');

  return withTransaction(transaction, () => transaction.store.get(executionId));
}

export async function heartbeatSimulationExecution(
  executionId: string,
  requestId: string,
  heartbeatAt: string,
): Promise<boolean> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(EXECUTIONS, 'readwrite', { durability: 'strict' });

  return withTransaction(transaction, async () => {
    const store = transaction.objectStore(EXECUTIONS);
    const current = await store.get(executionId);

    if (
      !current ||
      (current.execution.status !== 'running' && current.execution.status !== 'waiting_approval') ||
      current.workerLease?.requestId !== requestId
    ) {
      return false;
    }

    await store.put({
      ...current,
      workerLease: { requestId, heartbeatAt },
    });

    return true;
  });
}

export async function updateSimulationRecord(
  record: SimulationRecord,
  requestId?: string,
): Promise<void> {
  const database = await getWorkspaceDatabase();
  const stores: ExecutionTransactionStore[] = requestId
    ? [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS]
    : [EXECUTIONS, TRACE_EVENTS];
  const transaction = database.transaction(stores, 'readwrite', { durability: 'strict' });

  await withTransaction(transaction, async () => {
    const executionStore = transaction.objectStore(EXECUTIONS);
    const eventStore = transaction.objectStore(TRACE_EVENTS);
    const previous = await executionStore.get(record.execution.id);

    if (!previous) {
      abortWithError(transaction, new Error(`Execution "${record.execution.id}" does not exist.`));
    }

    if (
      previous.execution.status === 'completed' ||
      previous.execution.status === 'failed' ||
      previous.execution.status === 'cancelled'
    ) {
      abortWithError(
        transaction,
        new Error(`Execution "${record.execution.id}" is terminal and immutable.`),
      );
    }

    const eventInvariantError = validateAppendOnlyEvents(
      record.execution.id,
      previous.events,
      record.events,
    );

    if (eventInvariantError) abortWithError(transaction, eventInvariantError);

    if (
      record.execution.status !== previous.execution.status &&
      !canTransitionExecution(previous.execution.status, record.execution.status)
    ) {
      abortWithError(
        transaction,
        new Error(
          `Invalid execution transition: ${previous.execution.status} -> ${record.execution.status}.`,
        ),
      );
    }

    try {
      if (record.execution.status !== previous.execution.status) {
        transitionExecution(previous.execution.status, record.execution.status);
      }
    } catch (error) {
      abortWithError(
        transaction,
        error instanceof Error ? error : new Error('Invalid execution state transition.'),
      );
    }

    await Promise.all([
      executionStore.put(record),
      ...record.events
        .slice(previous.events.length)
        .map((event) => eventStore.add(persistedEvent(event))),
    ]);

    if (requestId) {
      const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
      const current = await requestStore.get(requestId);

      if (current?.status === 'running') {
        await requestStore.put({ ...current, updatedAt: new Date().toISOString() });
      }
    }
  });
}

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
  const records = await listSimulationRecords();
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
