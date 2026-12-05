'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RUNTIME_INTENTS } from '@/config/intents';
import { WORKSPACE_LABELS } from '@/config/labels';
import { recoverStaleExecutions } from '@/persistence/database';
import { DEFAULT_SIMULATION_CONFIG } from '@/runtime/contracts';
import type { RuntimeMessage } from '@/runtime/contracts';
import { SimulationWorkerClient } from '@/runtime/worker-client';
import { useExecutionRecords } from '@/hooks/use-execution-records';

export interface SimulationOptions {
  readonly provider?: 'local_simulation' | 'groq';
  readonly inputText: string;
  readonly seed: number;
  readonly failureProbability: number;
  readonly approvalProbability: number;
  readonly maxRetries: number;
}

const DEFAULT_OPTIONS: SimulationOptions = {
  inputText: 'Research the refund policy and summarise the relevant evidence.',
  seed: 48291,
  failureProbability: 8,
  approvalProbability: 10,
  maxRetries: 2,
};

export function useSimulationRuntime() {
  const { records, error: workspaceError, hydrated, refresh, upsertRecord } = useExecutionRecords();
  const workerRef = useRef<SimulationWorkerClient | null>(null);
  const bootstrapStarted = useRef(false);
  const activeExecutionRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeExecutionId, setActiveExecutionId] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const startSimulation = useCallback((count: number, options: SimulationOptions): void => {
    const worker = workerRef.current;

    if (!worker) return;

    setBusy(true);
    setRuntimeError(null);
    worker.send({
      type: RUNTIME_INTENTS.simulationStart,
      requestId: crypto.randomUUID(),
      input: options.inputText,
      provider: options.provider ?? 'local_simulation',
      config: {
        ...DEFAULT_SIMULATION_CONFIG,
        seed: options.seed,
        executionCount: options.provider === 'groq' ? 1 : count,
        behaviour: {
          ...DEFAULT_SIMULATION_CONFIG.behaviour,
          toolFailureProbability: options.failureProbability / 100,
          approvalProbability: options.approvalProbability / 100,
          retryPolicy: {
            ...DEFAULT_SIMULATION_CONFIG.behaviour.retryPolicy,
            maxRetries: options.maxRetries,
          },
        },
      },
    });
  }, []);

  const cancelSimulation = useCallback((): void => {
    const executionId = activeExecutionRef.current;
    const worker = workerRef.current;

    if (!executionId || !worker) return;

    worker.send({
      type: RUNTIME_INTENTS.simulationCancel,
      requestId: crypto.randomUUID(),
      executionId,
    });
  }, []);

  useEffect(() => {
    const worker = new SimulationWorkerClient();

    workerRef.current = worker;

    const unsubscribe = worker.subscribe((message: RuntimeMessage) => {
      if (message.type === RUNTIME_INTENTS.executionUpdated) {
        upsertRecord(message.record);

        if (message.record.execution.status === 'running') {
          activeExecutionRef.current = message.record.execution.id;
          setActiveExecutionId(message.record.execution.id);
        } else if (activeExecutionRef.current === message.record.execution.id) {
          activeExecutionRef.current = null;
          setActiveExecutionId(null);
        }
      } else if (message.type === RUNTIME_INTENTS.commandAccepted) {
        setBusy(false);
        void refresh().catch((cause: unknown) => {
          setRuntimeError(
            cause instanceof Error ? cause.message : WORKSPACE_LABELS.refreshExecutionsError,
          );
        });
      } else if (
        message.type === RUNTIME_INTENTS.commandError ||
        message.type === RUNTIME_INTENTS.runtimeError
      ) {
        setBusy(false);
        setRuntimeError(message.message);
      }
    });

    const recoveryInterval = window.setInterval(() => {
      void recoverStaleExecutions()
        .then((recovered) => (recovered > 0 ? refresh() : undefined))
        .catch((cause: unknown) => {
          setRuntimeError(
            cause instanceof Error ? cause.message : WORKSPACE_LABELS.recoverExecutionsError,
          );
        });
    }, 15_000);

    return () => {
      window.clearInterval(recoveryInterval);
      unsubscribe();
      worker.dispose();
      workerRef.current = null;
    };
  }, [refresh, upsertRecord]);

  useEffect(() => {
    if (!hydrated || bootstrapStarted.current) return;

    bootstrapStarted.current = true;

    if (records.length === 0) startSimulation(3, DEFAULT_OPTIONS);
  }, [hydrated, records.length, startSimulation]);

  return {
    records,
    busy,
    activeExecutionId,
    runtimeError,
    workspaceError,
    hydrated,
    startSimulation,
    cancelSimulation,
  };
}
