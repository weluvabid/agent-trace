import type { SimulationRecord } from '../runtime/contracts';
import {
  getSimulationRecord,
  listSimulationRecords,
  saveSimulationRecord,
  updateSimulationRecord,
  recoverStaleExecutions,
} from './database';

export interface ExecutionRepository {
  list(): Promise<SimulationRecord[]>;
  get(executionId: string): Promise<SimulationRecord | undefined>;
  insert(record: SimulationRecord): Promise<void>;
  update(record: SimulationRecord): Promise<void>;
}

export const indexedDbExecutionRepository: ExecutionRepository = {
  list: async () => {
    await recoverStaleExecutions();

    return listSimulationRecords();
  },
  get: getSimulationRecord,
  insert: saveSimulationRecord,
  update: updateSimulationRecord,
};
