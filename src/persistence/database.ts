import type { TraceEvent } from '../domain/model';
import type { SimulationRecord } from '../runtime/contracts';

const DATABASE_NAME = 'agenttrace-workspace';
const DATABASE_VERSION = 2;
const EXECUTIONS = 'executions';
const TRACE_EVENTS = 'traceEvents';
const AGENTS = 'agents';
const AGENT_VERSIONS = 'agentVersions';
const SIMULATION_CONFIGS = 'simulationConfigs';
const EVALUATION_SUITES = 'evaluationSuites';
const EVALUATION_RESULTS = 'evaluationResults';
const CHECKPOINTS = 'simulationCheckpoints';

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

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
      ]) {
        if (!database.objectStoreNames.contains(store)) {
          database.createObjectStore(store, { keyPath: 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Unable to open AgentTrace database.'));
    request.onblocked = () => reject(new Error('Database upgrade is blocked by another open tab.'));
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

export async function saveSimulationRecord(record: SimulationRecord): Promise<void> {
  const database = await openDatabase();

  try {
    const transaction = database.transaction([EXECUTIONS, TRACE_EVENTS], 'readwrite', {
      durability: 'strict',
    });

    transaction.objectStore(EXECUTIONS).add(record);
    appendEvents(transaction.objectStore(TRACE_EVENTS), record.events);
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

export async function updateSimulationRecord(record: SimulationRecord): Promise<void> {
  const database = await openDatabase();

  try {
    const transaction = database.transaction([EXECUTIONS, TRACE_EVENTS], 'readwrite', {
      durability: 'strict',
    });
    const executionStore = transaction.objectStore(EXECUTIONS);
    const eventStore = transaction.objectStore(TRACE_EVENTS);
    const request = executionStore.get(record.execution.id);

    request.onsuccess = () => {
      const previous = request.result as SimulationRecord | undefined;

      if (!previous) {
        transaction.abort();

        return;
      }

      if (record.events.length < previous.events.length) {
        transaction.abort();

        return;
      }

      for (let index = 0; index < previous.events.length; index += 1) {
        if (JSON.stringify(previous.events[index]) !== JSON.stringify(record.events[index])) {
          transaction.abort();

          return;
        }
      }

      executionStore.put(record);
      appendEvents(eventStore, record.events.slice(previous.events.length));
    };
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}
