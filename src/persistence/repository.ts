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
import { recoverPageUnloadMarkers } from './unload-recovery';

export interface ExecutionRepository {
  list(): Promise<SimulationRecord[]>;
  get(executionId: string): Promise<SimulationRecord | undefined>;
  insert(record: SimulationRecord, requestId?: string): Promise<void>;
  update(record: SimulationRecord, requestId?: string): Promise<void>;
}

export const indexedDbExecutionRepository: ExecutionRepository = {
  list: async () => {
    const unloadRecovery = await recoverPageUnloadMarkers();

    if (unloadRecovery.pending === 0) {
      await recoverStaleExecutions();
    }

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
