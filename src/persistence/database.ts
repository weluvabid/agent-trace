import { canTransitionExecution, transitionExecution } from '../domain/state-machine';
import { validateAppendOnlyEvents } from './invariants';
import type { SimulationRecord } from '../runtime/contracts';
import { getWorkspaceDatabase, type SimulationRequestRecord } from './database-config';
import {
  EXECUTIONS,
  TRACE_EVENTS,
  SIMULATION_REQUESTS,
  type ExecutionTransactionStore,
  abortWithError,
  persistedEvent,
  withTransaction,
} from './database-transaction';

export {
  failRunningExecutionAfterWorkerCrash,
  cancelExecutionsAfterPageUnload,
  recoverStaleExecutions,
} from './recovery-store';

export type { SimulationRequestRecord } from './database-config';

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
