'use client';

import { useCallback, useEffect } from 'react';
import { WORKSPACE_CHANNEL } from '@/config/channels';
import { WORKSPACE_LABELS } from '@/config/labels';
import { useExecutionStore } from '@/application/executions/execution-store';
import { indexedDbExecutionRepository } from '@/persistence/repository';
import type { SimulationRecord } from '@/runtime/contracts';

/** Loads the shared execution snapshot and keeps it synchronised across browser tabs. */
export function useExecutionRecords() {
  const records = useExecutionStore((state) => state.records);
  const error = useExecutionStore((state) => state.error);
  const hydrated = useExecutionStore((state) => state.hydrated);
  const setRecords = useExecutionStore((state) => state.setRecords);
  const upsertRecord = useExecutionStore((state) => state.upsertRecord);
  const setError = useExecutionStore((state) => state.setError);

  const refresh = useCallback(async (): Promise<SimulationRecord[]> => {
    try {
      const next = await indexedDbExecutionRepository.list();

      setRecords(next);

      return [...next];
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : WORKSPACE_LABELS.loadExecutionsError);
      throw cause;
    }
  }, [setError, setRecords]);

  useEffect(() => {
    const channel = new BroadcastChannel(WORKSPACE_CHANNEL);
    const handleWorkspaceUpdate = (): void => {
      void refresh().catch(() => {
        // The store retains the error for the consuming feature to render.
      });
    };

    channel.addEventListener('message', handleWorkspaceUpdate);
    void refresh().catch(() => {
      // The store retains the error for the consuming feature to render.
    });

    return () => {
      channel.removeEventListener('message', handleWorkspaceUpdate);
      channel.close();
    };
  }, [refresh]);

  return { records, error, hydrated, refresh, upsertRecord };
}
