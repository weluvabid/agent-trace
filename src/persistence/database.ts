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

import { WORKSPACE_DATABASE_NAME, WORKSPACE_DATABASE_VERSION } from './database-config';
const EXECUTIONS = 'executions';
const TRACE_EVENTS = 'traceEvents';
const AGENTS = 'agents';
const AGENT_VERSIONS = 'agentVersions';
const SIMULATION_CONFIGS = 'simulationConfigs';
const EVALUATION_SUITES = 'evaluationSuites';
const EVALUATION_RESULTS = 'evaluationResults';
const CHECKPOINTS = 'simulationCheckpoints';
const SIMULATION_REQUESTS = 'simulationRequests';

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(WORKSPACE_DATABASE_NAME, WORKSPACE_DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(EXECUTIONS)) {
        database.createObjectStore(EXECUTIONS, { keyPath: 'execution.id' });
      }

      if (!database.objectStoreNames.contains(TRACE_EVENTS)) {
        const events = database.createObjectStore(TRACE_EVENTS, { keyPath: 'key' });

        events.createIndex('executionId', 'executionId', { unique: false });
        events.createIndex('eventId', 'eventId', { unique: true });
      }

      for (const store of [
        AGENTS,
        AGENT_VERSIONS,
        SIMULATION_CONFIGS,
        EVALUATION_SUITES,
        EVALUATION_RESULTS,
        CHECKPOINTS,
        SIMULATION_REQUESTS,
      ]) {
        if (!database.objectStoreNames.contains(store)) {
          database.createObjectStore(store, { keyPath: 'id' });
        }
      }
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Unable to open AgentTrace database.'));
    request.onblocked = () => reject(new Error('Database upgrade is blocked by another open tab.'));
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Persistence transaction failed.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Persistence transaction aborted.'));
  });
}

function eventKey(event: TraceEvent): string {
  return `${event.executionId}:${event.sequence.toString().padStart(12, '0')}`;
}

function appendEvents(store: IDBObjectStore, events: readonly TraceEvent[]): void {
  for (const event of events) {
    store.add({ key: eventKey(event), eventId: event.id, executionId: event.executionId, event });
  }
}

export interface SimulationRequestRecord {
  readonly id: string;
  readonly status: 'running' | 'completed' | 'failed';
  readonly executionIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly error?: string;
}

export async function claimSimulationRequest(
  requestId: string,
  now = new Date().toISOString(),
): Promise<{ readonly claimed: boolean; readonly existing?: SimulationRequestRecord }> {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(SIMULATION_REQUESTS, 'readwrite', {
      durability: 'strict',
    });
    const store = transaction.objectStore(SIMULATION_REQUESTS);
    let claimed = false;
    let existing: SimulationRequestRecord | undefined;
    const request = store.get(requestId);

    request.onsuccess = () => {
      existing = request.result as SimulationRequestRecord | undefined;

      if (existing) return;

      store.add({
        id: requestId,
        status: 'running',
        executionIds: [],
        createdAt: now,
        updatedAt: now,
      } satisfies SimulationRequestRecord);
      claimed = true;
    };

    await transactionDone(transaction);

    return { claimed, existing };
  } finally {
    database.close();
  }
}

export async function finishSimulationRequest(
  requestId: string,
  status: 'completed' | 'failed',
  error?: string,
  now = new Date().toISOString(),
): Promise<void> {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(SIMULATION_REQUESTS, 'readwrite', {
      durability: 'strict',
    });
    const store = transaction.objectStore(SIMULATION_REQUESTS);
    const request = store.get(requestId);
    let validationError: Error | undefined;

    request.onsuccess = () => {
      const current = request.result as SimulationRequestRecord | undefined;

      if (!current) {
        validationError = new Error(`Simulation request "${requestId}" was not claimed.`);
        transaction.abort();

        return;
      }

      if (current.status !== 'running') return;

      store.put({
        ...current,
        status,
        updatedAt: now,
        ...(error ? { error } : {}),
      } satisfies SimulationRequestRecord);
    };

    try {
      await transactionDone(transaction);
    } catch (cause) {
      if (validationError) throw validationError;

      throw cause;
    }
  } finally {
    database.close();
  }
}

export async function saveSimulationRecord(
  record: SimulationRecord,
  requestId?: string,
): Promise<void> {
  const database = await openDatabase();

  try {
    const stores = requestId
      ? [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS]
      : [EXECUTIONS, TRACE_EVENTS];
    const transaction = database.transaction(stores, 'readwrite', { durability: 'strict' });

    transaction.objectStore(EXECUTIONS).add(record);
    appendEvents(transaction.objectStore(TRACE_EVENTS), record.events);

    if (requestId) {
      const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
      const request = requestStore.get(requestId);

      request.onsuccess = () => {
        const current = request.result as SimulationRequestRecord | undefined;

        if (!current || current.status !== 'running') {
          transaction.abort();

          return;
        }

        requestStore.put({
          ...current,
          executionIds: current.executionIds.includes(record.execution.id)
            ? current.executionIds
            : [...current.executionIds, record.execution.id],
          updatedAt: new Date().toISOString(),
        } satisfies SimulationRequestRecord);
      };
    }

    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function listSimulationRecords(): Promise<SimulationRecord[]> {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(EXECUTIONS, 'readonly');
    const records = await new Promise<SimulationRecord[]>((resolve, reject) => {
      const request = transaction.objectStore(EXECUTIONS).getAll();

      request.onsuccess = () => resolve(request.result as SimulationRecord[]);
      request.onerror = () => reject(request.error ?? new Error('Unable to read executions.'));
    });

    return records.sort(
      (left, right) => Date.parse(right.execution.startedAt) - Date.parse(left.execution.startedAt),
    );
  } finally {
    database.close();
  }
}

export async function getSimulationRecord(
  executionId: string,
): Promise<SimulationRecord | undefined> {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(EXECUTIONS, 'readonly');

    return await new Promise<SimulationRecord | undefined>((resolve, reject) => {
      const request = transaction.objectStore(EXECUTIONS).get(executionId);

      request.onsuccess = () => resolve(request.result as SimulationRecord | undefined);
      request.onerror = () => reject(request.error ?? new Error('Unable to read execution.'));
    });
  } finally {
    database.close();
  }
}

export async function updateSimulationRecord(
  record: SimulationRecord,
  requestId?: string,
): Promise<void> {
  const database = await openDatabase();

  try {
    const stores = requestId
      ? [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS]
      : [EXECUTIONS, TRACE_EVENTS];
    const transaction = database.transaction(stores, 'readwrite', { durability: 'strict' });
    const executionStore = transaction.objectStore(EXECUTIONS);
    const eventStore = transaction.objectStore(TRACE_EVENTS);
    let validationError: Error | undefined;
    const request = executionStore.get(record.execution.id);

    request.onsuccess = () => {
      const previous = request.result as SimulationRecord | undefined;

      if (!previous) {
        validationError = new Error(`Execution "${record.execution.id}" does not exist.`);
        transaction.abort();

        return;
      }

      if (
        previous.execution.status === 'completed' ||
        previous.execution.status === 'failed' ||
        previous.execution.status === 'cancelled'
      ) {
        validationError = new Error(
          `Execution "${record.execution.id}" is terminal and immutable.`,
        );
        transaction.abort();

        return;
      }

      const eventInvariantError = validateAppendOnlyEvents(
        record.execution.id,
        previous.events,
        record.events,
      );

      if (eventInvariantError) {
        validationError = eventInvariantError;
        transaction.abort();

        return;
      }

      if (
        record.execution.status !== previous.execution.status &&
        !canTransitionExecution(previous.execution.status, record.execution.status)
      ) {
        validationError = new Error(
          `Invalid execution transition: ${previous.execution.status} -> ${record.execution.status}.`,
        );
        transaction.abort();

        return;
      }

      try {
        if (record.execution.status !== previous.execution.status) {
          transitionExecution(previous.execution.status, record.execution.status);
        }
      } catch (error) {
        validationError =
          error instanceof Error ? error : new Error('Invalid execution state transition.');
        transaction.abort();

        return;
      }

      executionStore.put(record);
      appendEvents(eventStore, record.events.slice(previous.events.length));

      if (requestId) {
        const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
        const requestRecordRequest = requestStore.get(requestId);

        requestRecordRequest.onsuccess = () => {
          const current = requestRecordRequest.result as SimulationRequestRecord | undefined;

          if (current?.status === 'running') {
            requestStore.put({ ...current, updatedAt: new Date().toISOString() });
          }
        };
      }
    };

    try {
      await transactionDone(transaction);
    } catch (error) {
      if (validationError) throw validationError;

      throw error;
    }
  } finally {
    database.close();
  }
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
    const database = await openDatabase();

    try {
      const transaction = database.transaction(
        [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS],
        'readwrite',
        { durability: 'strict' },
      );
      const executionStore = transaction.objectStore(EXECUTIONS);
      const eventStore = transaction.objectStore(TRACE_EVENTS);
      const request = executionStore.get(executionId);
      let changed = false;

      request.onsuccess = () => {
        const current = request.result as SimulationRecord | undefined;

        if (!current || current.execution.status !== 'running') return;

        const failed = createWorkerFailureRecord(current, message, new Date(now).toISOString());
        const event = failed.events[failed.events.length - 1];

        executionStore.put(failed);

        const existingEvent = eventStore.get(eventKey(event));

        existingEvent.onsuccess = () => {
          if (!existingEvent.result) {
            eventStore.add({
              key: eventKey(event),
              eventId: event.id,
              executionId: event.executionId,
              event,
            });
          }
        };

        const requestId = current.workerLease?.requestId;

        if (requestId) {
          const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
          const requestRecordRequest = requestStore.get(requestId);

          requestRecordRequest.onsuccess = () => {
            const requestRecord = requestRecordRequest.result as
              SimulationRequestRecord | undefined;

            if (requestRecord?.status === 'running') {
              requestStore.put({
                ...requestRecord,
                status: 'failed',
                updatedAt: new Date(now).toISOString(),
                error: message,
              } satisfies SimulationRequestRecord);
            }
          };
        }

        changed = true;
      };

      await transactionDone(transaction);

      return changed;
    } finally {
      database.close();
    }
  });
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
      const database = await openDatabase();

      try {
        const transaction = database.transaction(
          [EXECUTIONS, TRACE_EVENTS, SIMULATION_REQUESTS],
          'readwrite',
          { durability: 'strict' },
        );
        const executionStore = transaction.objectStore(EXECUTIONS);
        const eventStore = transaction.objectStore(TRACE_EVENTS);
        const request = executionStore.get(candidate.execution.id);
        let changed = false;

        request.onsuccess = () => {
          const current = request.result as SimulationRecord | undefined;

          if (
            !current ||
            current.execution.status !== 'running' ||
            !isWorkerLeaseStale(current.workerLease?.heartbeatAt, now, leaseTimeoutMs)
          ) {
            return;
          }

          const failed = createInterruptedExecutionRecord(current, new Date(now).toISOString());
          const event = failed.events[failed.events.length - 1];

          executionStore.put(failed);
          const existingEvent = eventStore.get(eventKey(event));

          existingEvent.onsuccess = () => {
            if (!existingEvent.result) {
              eventStore.add({
                key: eventKey(event),
                eventId: event.id,
                executionId: event.executionId,
                event,
              });
            }
          };

          const requestId = current.workerLease?.requestId;

          if (requestId) {
            const requestStore = transaction.objectStore(SIMULATION_REQUESTS);
            const request = requestStore.get(requestId);

            request.onsuccess = () => {
              const requestRecord = request.result as SimulationRequestRecord | undefined;

              if (requestRecord?.status === 'running') {
                requestStore.put({
                  ...requestRecord,
                  status: 'failed',
                  updatedAt: new Date(now).toISOString(),
                  error: 'Execution recovered after its worker stopped.',
                } satisfies SimulationRequestRecord);
              }
            };
          }

          changed = true;
        };

        await transactionDone(transaction);

        return changed;
      } finally {
        database.close();
      }
    });

    if (didRecover) recovered += 1;
  }

  return recovered;
}
