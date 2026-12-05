import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TraceEvent } from '../domain/model';
import type { SimulationRecord } from '../runtime/contracts';

export const WORKSPACE_DATABASE_NAME = 'agenttrace-workspace';
export const WORKSPACE_DATABASE_VERSION = 4;

export interface SimulationRequestRecord {
  readonly id: string;
  readonly status: 'running' | 'completed' | 'failed';
  readonly executionIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly error?: string;
}

export interface WorkspaceRecord {
  readonly id: string;
}

export interface PersistedTraceEvent {
  readonly key: string;
  readonly eventId: string;
  readonly executionId: string;
  readonly event: TraceEvent;
}

export interface AgentTraceDatabase extends DBSchema {
  executions: {
    key: string;
    value: SimulationRecord;
  };
  traceEvents: {
    key: string;
    value: PersistedTraceEvent;
    indexes: {
      executionId: string;
      eventId: string;
    };
  };
  agents: {
    key: string;
    value: WorkspaceRecord;
  };
  agentVersions: {
    key: string;
    value: WorkspaceRecord;
  };
  simulationConfigs: {
    key: string;
    value: WorkspaceRecord;
  };
  evaluationSuites: {
    key: string;
    value: WorkspaceRecord;
  };
  evaluationResults: {
    key: string;
    value: WorkspaceRecord;
  };
  simulationRequests: {
    key: string;
    value: SimulationRequestRecord;
  };
}

let databasePromise: Promise<IDBPDatabase<AgentTraceDatabase>> | undefined;

export function getWorkspaceDatabase(): Promise<IDBPDatabase<AgentTraceDatabase>> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }

  if (!databasePromise) {
    let connection: IDBPDatabase<AgentTraceDatabase> | undefined;
    const opening: Promise<IDBPDatabase<AgentTraceDatabase>> = openDB<AgentTraceDatabase>(
      WORKSPACE_DATABASE_NAME,
      WORKSPACE_DATABASE_VERSION,
      {
        upgrade(database, _oldVersion, _newVersion, transaction) {
          if (!database.objectStoreNames.contains('executions')) {
            database.createObjectStore('executions', { keyPath: 'execution.id' });
          }

          if (!database.objectStoreNames.contains('traceEvents')) {
            database.createObjectStore('traceEvents', { keyPath: 'key' });
          }

          const events = transaction.objectStore('traceEvents');

          if (!events.indexNames.contains('executionId')) {
            events.createIndex('executionId', 'executionId', { unique: false });
          }

          if (!events.indexNames.contains('eventId')) {
            events.createIndex('eventId', 'eventId', { unique: true });
          }

          // This store existed in an earlier schema but is intentionally absent from
          // AgentTraceDatabase. Use the native IndexedDB type for legacy-store migration.
          const legacyDatabase = database as unknown as IDBDatabase;

          if (
            _oldVersion < 4 &&
            legacyDatabase.objectStoreNames.contains('simulationCheckpoints')
          ) {
            legacyDatabase.deleteObjectStore('simulationCheckpoints');
          }

          for (const store of [
            'agents',
            'agentVersions',
            'simulationConfigs',
            'evaluationSuites',
            'evaluationResults',
            'simulationRequests',
          ] as const) {
            if (!database.objectStoreNames.contains(store)) {
              database.createObjectStore(store, { keyPath: 'id' });
            }
          }
        },
        blocked() {
          // Keep the open request pending; it will complete when the blocking tab closes.
        },
        blocking() {
          connection?.close();

          if (databasePromise === opening) databasePromise = undefined;
        },
        terminated() {
          if (databasePromise === opening) databasePromise = undefined;
        },
      },
    );

    databasePromise = opening;
    void opening.then(
      (database) => {
        connection = database;
      },
      () => {
        if (databasePromise === opening) databasePromise = undefined;
      },
    );
  }

  return databasePromise;
}

/** Deletes the complete local workspace after all active executions have stopped. */
export async function deleteWorkspaceDatabase(onBlocked?: () => void): Promise<void> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction('executions', 'readonly');
  const executions = await transaction.store.getAll();

  await transaction.done;

  const active = executions.filter(
    (record) =>
      record.execution.status === 'running' || record.execution.status === 'waiting_approval',
  );

  if (active.length > 0) {
    throw new Error(
      `Stop or finish ${active.length} active execution${active.length === 1 ? '' : 's'} before resetting the workspace.`,
    );
  }

  database.close();
  databasePromise = undefined;

  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(WORKSPACE_DATABASE_NAME);

    request.onblocked = () => onBlocked?.();
    request.onerror = () =>
      reject(request.error ?? new Error('Unable to delete the local workspace.'));
    request.onsuccess = () => resolve();
  });

  await getWorkspaceDatabase();
}
