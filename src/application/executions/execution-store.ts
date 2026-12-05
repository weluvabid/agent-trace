import { create } from 'zustand';
import type { SimulationRecord } from '@/runtime/contracts';

interface ExecutionStoreState {
  readonly records: readonly SimulationRecord[];
  readonly hydrated: boolean;
  readonly error: string | null;
  setRecords: (records: readonly SimulationRecord[]) => void;
  upsertRecord: (record: SimulationRecord) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

/** Shared, ephemeral execution workspace state. IndexedDB remains the durable source of truth. */
export const useExecutionStore = create<ExecutionStoreState>((set) => ({
  records: [],
  hydrated: false,
  error: null,
  setRecords: (records) => set({ records, hydrated: true, error: null }),
  upsertRecord: (record) =>
    set((state) => ({
      records: [
        record,
        ...state.records.filter((item) => item.execution.id !== record.execution.id),
      ],
    })),
  setError: (error) => set({ error }),
  reset: () => set({ records: [], hydrated: false, error: null }),
}));
