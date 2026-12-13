'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RUNTIME_INTENTS } from '@/config/intents';
import { WORKSPACE_LABELS } from '@/config/labels';
import { DEFAULT_SIMULATION_CONFIG } from '@/runtime/contracts';
import type { RuntimeMessage } from '@/runtime/contracts';
import { SimulationWorkerClient } from '@/runtime/worker-client';
import { useExecutionRecords } from '@/hooks/use-execution-records';
import { recordPageUnload } from '@/persistence/unload-recovery';
import { toast } from 'sonner';

export interface SimulationOptions {
  readonly provider?: 'local_simulation' | 'groq';
  readonly inputText: string;
  readonly seed: number;
  readonly failureProbability: number;
  readonly approvalProbability: number;
  readonly maxRetries: number;
}

const DEFAULT_OPTIONS: SimulationOptions = {
  inputText:
    'Research the refund policy in the available local knowledge corpus and summarise the relevant evidence. Use only retrieved fixture evidence.',
  seed: 48291,
  failureProbability: 8,
  approvalProbability: 0,
  maxRetries: 2,
};

export function useSimulationRuntime() {
  const { records, error: workspaceError, hydrated, refresh, upsertRecord } = useExecutionRecords();
  const workerRef = useRef<SimulationWorkerClient | null>(null);
  const bootstrapStarted = useRef(false);
  const activeExecutionRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelPending, setCancelPending] = useState(false);
  const [activeExecutionId, setActiveExecutionId] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  useEffect(() => {
    if (workspaceError) {
      toast.error(workspaceError, { id: `workspace-error-${workspaceError}` });
    }
  }, [workspaceError]);

  const startSimulation = useCallback((options: SimulationOptions): void => {
    const worker = workerRef.current;

    if (!worker) return;

    setBusy(true);
    setCancelPending(false);
    setRuntimeError(null);
    worker.send({
      type: RUNTIME_INTENTS.simulationStart,
      requestId: crypto.randomUUID(),
      input: options.inputText,
      provider: options.provider ?? 'local_simulation',
      config: {
        ...DEFAULT_SIMULATION_CONFIG,
        seed: options.seed,
        executionCount: 1,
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

  const cancelSimulation = useCallback(
    (targetExecutionId?: string): void => {
      const executionId = targetExecutionId ?? activeExecutionRef.current;
      const worker = workerRef.current;

      if (!executionId || !worker || cancelPending) return;

      setCancelPending(true);
      worker.send({
        type: RUNTIME_INTENTS.simulationCancel,
        requestId: crypto.randomUUID(),
        executionId,
      });
    },
    [cancelPending],
  );

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (!activeExecutionRef.current) return;

      event.preventDefault();
      // Required by Chromium/Firefox to request the native confirmation dialog.
      event.returnValue = '';
    };

    const onPageHide = (event: PageTransitionEvent): void => {
      // A bfcache transition is not a departure; the page and worker may resume.
      if (event.persisted) return;

      const executionId = activeExecutionRef.current;

      if (!executionId) return;

      recordPageUnload([executionId]);
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  useEffect(() => {
    const worker = new SimulationWorkerClient();

    workerRef.current = worker;

    const unsubscribe = worker.subscribe((message: RuntimeMessage) => {
      if (message.type === RUNTIME_INTENTS.executionUpdated) {
        upsertRecord(message.record);

        if (
          message.record.execution.status === 'running' ||
          message.record.execution.status === 'waiting_approval'
        ) {
          activeExecutionRef.current = message.record.execution.id;
          setActiveExecutionId(message.record.execution.id);
        } else if (activeExecutionRef.current === message.record.execution.id) {
          activeExecutionRef.current = null;
          setActiveExecutionId(null);
          setCancelPending(false);
        }
      } else if (message.type === RUNTIME_INTENTS.providerFallback) {
        toast.warning('Groq is unavailable. A local simulation was started instead.', {
          description: message.reason,
        });
      } else if (message.type === RUNTIME_INTENTS.cancelRequested) {
        setCancelPending(true);
      } else if (message.type === RUNTIME_INTENTS.commandAccepted) {
        setBusy(false);
        setCancelPending(false);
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
        setCancelPending(false);
        setRuntimeError(message.message);
        toast.error(message.message, { id: `runtime-error-${message.message}` });
      }
    });

    return () => {
      unsubscribe();
      worker.dispose();
      workerRef.current = null;
    };
  }, [refresh, upsertRecord]);

  useEffect(() => {
    if (!hydrated || bootstrapStarted.current) return;

    bootstrapStarted.current = true;

    if (records.length === 0) startSimulation(DEFAULT_OPTIONS);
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
    cancelPending,
  };
}
