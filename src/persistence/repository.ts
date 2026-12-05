import type { SimulationRecord } from '../runtime/contracts';
import {
  getSimulationRecord,
  listSimulationRecords,
  saveSimulationRecord,
  updateSimulationRecord,
  recoverStaleExecutions,
  heartbeatSimulationExecution,
  claimSimulationRequest,
  finishSimulationRequest,
  failRunningExecutionAfterWorkerCrash,
} from './database';

export interface ExecutionRepository {
  list(): Promise<SimulationRecord[]>;
  get(executionId: string): Promise<SimulationRecord | undefined>;
  insert(record: SimulationRecord, requestId?: string): Promise<void>;
  update(record: SimulationRecord, requestId?: string): Promise<void>;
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

export {
  claimSimulationRequest,
  finishSimulationRequest,
  failRunningExecutionAfterWorkerCrash,
  heartbeatSimulationExecution,
};
