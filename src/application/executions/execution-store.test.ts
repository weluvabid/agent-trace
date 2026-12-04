import { beforeEach, describe, expect, it } from 'vitest';
import type { SimulationRecord } from '@/runtime/contracts';
import { useExecutionStore } from './execution-store';

function record(id: string, seed: number): SimulationRecord {
  return {
    execution: { id },
    events: [],
    seed,
    algorithmVersion: 'test',
    configHash: 'test',
  } as unknown as SimulationRecord;
}

describe('execution workspace store', () => {
  beforeEach(() => {
    useExecutionStore.setState({ records: [], hydrated: false, error: null });
  });

  it('upserts records by execution ID without duplicating them', () => {
    const first = record('execution-1', 1);
    const updated = record('execution-1', 2);
    const second = record('execution-2', 3);

    useExecutionStore.getState().upsertRecord(first);
    useExecutionStore.getState().upsertRecord(second);
    useExecutionStore.getState().upsertRecord(updated);

    const records = useExecutionStore.getState().records;

    expect(records).toHaveLength(2);
    expect(records[0]).toBe(updated);
    expect(records[1]).toBe(second);
  });

  it('marks a complete snapshot as hydrated and clears a previous error', () => {
    useExecutionStore.getState().setError('IndexedDB unavailable');
    useExecutionStore.getState().setRecords([]);

    expect(useExecutionStore.getState().hydrated).toBe(true);
    expect(useExecutionStore.getState().error).toBeNull();
  });
});
