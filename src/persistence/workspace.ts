import { getWorkspaceDatabase, type WorkspaceRecord } from './database-config';

type WorkspaceStoreName =
  | 'agents'
  | 'agentVersions'
  | 'evaluationSuites'
  | 'evaluationResults'
  | 'simulationConfigs'
  | 'simulationCheckpoints';

export async function putWorkspaceRecord<T extends WorkspaceRecord>(
  storeName: WorkspaceStoreName,
  record: T,
): Promise<void> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(storeName, 'readwrite');

  await transaction.objectStore(storeName).put(record);
  await transaction.done;
}

export async function addWorkspaceRecord<T extends WorkspaceRecord>(
  storeName: WorkspaceStoreName,
  record: T,
): Promise<void> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(storeName, 'readwrite');

  await transaction.objectStore(storeName).add(record);
  await transaction.done;
}

export async function listWorkspaceRecords<T>(storeName: WorkspaceStoreName): Promise<T[]> {
  const database = await getWorkspaceDatabase();
  const transaction = database.transaction(storeName, 'readonly');
  const records = await transaction.objectStore(storeName).getAll();

  await transaction.done;

  return records as T[];
}
