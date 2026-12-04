import { WORKSPACE_DATABASE_NAME, WORKSPACE_DATABASE_VERSION } from './database-config';

async function openWorkspace(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(WORKSPACE_DATABASE_NAME, WORKSPACE_DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      const stores = [
        ['executions', 'execution.id'],
        ['traceEvents', 'key'],
        ['agents', 'id'],
        ['agentVersions', 'id'],
        ['simulationConfigs', 'id'],
        ['evaluationSuites', 'id'],
        ['evaluationResults', 'id'],
        ['simulationCheckpoints', 'id'],
        ['simulationRequests', 'id'],
      ] as const;

      for (const [name, keyPath] of stores) {
        if (!database.objectStoreNames.contains(name)) {
          const store = database.createObjectStore(name, { keyPath });

          if (name === 'traceEvents') {
            store.createIndex('executionId', 'executionId', { unique: false });
            store.createIndex('eventId', 'eventId', { unique: true });
          }
        }
      }
    };
    request.onerror = () => reject(request.error ?? new Error('Unable to open workspace.'));
    request.onblocked = () =>
      reject(new Error('Workspace upgrade is blocked by another open tab.'));
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

export async function putWorkspaceRecord<T extends { readonly id: string }>(
  storeName:
    | 'agents'
    | 'agentVersions'
    | 'evaluationSuites'
    | 'evaluationResults'
    | 'simulationConfigs'
    | 'simulationCheckpoints',
  record: T,
): Promise<void> {
  const database = await openWorkspace();

  try {
    const transaction = database.transaction(storeName, 'readwrite');

    transaction.objectStore(storeName).put(record);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Workspace write failed.'));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('Workspace write aborted.'));
    });
  } finally {
    database.close();
  }
}

export async function addWorkspaceRecord<T extends { readonly id: string }>(
  storeName:
    | 'agents'
    | 'agentVersions'
    | 'evaluationSuites'
    | 'evaluationResults'
    | 'simulationConfigs'
    | 'simulationCheckpoints',
  record: T,
): Promise<void> {
  const database = await openWorkspace();

  try {
    const transaction = database.transaction(storeName, 'readwrite');

    transaction.objectStore(storeName).add(record);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Workspace insert failed.'));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('Workspace insert aborted.'));
    });
  } finally {
    database.close();
  }
}

export async function listWorkspaceRecords<T>(
  storeName:
    | 'agents'
    | 'agentVersions'
    | 'evaluationSuites'
    | 'evaluationResults'
    | 'simulationConfigs'
    | 'simulationCheckpoints',
): Promise<T[]> {
  const database = await openWorkspace();

  try {
    const transaction = database.transaction(storeName, 'readonly');
    const request = transaction.objectStore(storeName).getAll();

    return await new Promise<T[]>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error ?? new Error('Workspace read failed.'));
    });
  } finally {
    database.close();
  }
}
