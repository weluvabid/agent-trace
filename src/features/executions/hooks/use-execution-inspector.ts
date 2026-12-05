'use client';

import { getActiveExecutionDuration } from '@/domain/execution-duration';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WORKSPACE_CHANNEL } from '@/config/channels';
import { RUNTIME_INTENTS } from '@/config/intents';
import { canManuallyResumeExecution } from '@/domain/approval';
import type { Execution, TraceEvent, ReconstructedTrace } from '@/domain/model';
import { indexedDbExecutionRepository } from '@/persistence/repository';
import { reconstructTrace } from '@/trace-engine/reconstruct';
import type { RuntimeMessage, SimulationRecord } from '@/runtime/contracts';
import { SimulationWorkerClient } from '@/runtime/worker-client';

interface UseExecutionInspectorOptions {
  readonly execution: Execution;
  readonly events: readonly TraceEvent[];
}

export function useExecutionInspector({
  execution: initialExecution,
  events: initialEvents,
}: UseExecutionInspectorOptions) {
  const [events, setEvents] = useState<readonly TraceEvent[]>(initialEvents);
  const [execution, setExecution] = useState<Execution>(initialExecution);
  const [pendingAction, setPendingAction] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState(initialEvents[0]?.id ?? '');
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const workerRef = useRef<SimulationWorkerClient | null>(null);

  useEffect(() => {
    const worker = new SimulationWorkerClient();

    workerRef.current = worker;

    const applyRecord = (record: SimulationRecord): void => {
      setExecution(record.execution);
      setEvents(record.events);
      setSelectedEventId((current) =>
        record.events.some((event) => event.id === current)
          ? current
          : (record.events.at(-1)?.id ?? ''),
      );
      setExpandedEventId((current) =>
        current && record.events.some((event) => event.id === current) ? current : null,
      );
      setPendingAction(false);
      setActionError(null);
    };

    const channel = new BroadcastChannel(WORKSPACE_CHANNEL);
    const onWorkspaceUpdate = (
      event: MessageEvent<{ executionId?: string; type?: string }>,
    ): void => {
      if (
        event.data.executionId !== initialExecution.id &&
        event.data.type !== 'workspace-recovery'
      ) {
        return;
      }

      void indexedDbExecutionRepository
        .get(initialExecution.id)
        .then((record) => {
          if (record) applyRecord(record);
        })
        .catch((error: unknown) => {
          setActionError(error instanceof Error ? error.message : 'Unable to refresh execution.');
        });
    };

    channel.addEventListener('message', onWorkspaceUpdate);

    const unsubscribe = worker.subscribe((message: RuntimeMessage) => {
      if (
        message.type === RUNTIME_INTENTS.executionUpdated &&
        message.record.execution.id === initialExecution.id
      ) {
        applyRecord(message.record);
      } else if (message.type === RUNTIME_INTENTS.commandError) {
        setPendingAction(false);
        setActionError(message.message);
      }
    });

    return () => {
      unsubscribe();
      channel.removeEventListener('message', onWorkspaceUpdate);
      channel.close();
      worker.dispose();
      workerRef.current = null;
    };
  }, [initialExecution.id]);

  const currentTrace = useMemo<ReconstructedTrace>(() => reconstructTrace({ events }), [events]);
  const toolCallCount = currentTrace.events.filter((event) => event.type === 'tool_call').length;
  const errorCount = currentTrace.events.filter((event) => event.type === 'error').length;
  const durationMs = getActiveExecutionDuration(
    execution.startedAt,
    execution.completedAt,
    currentTrace.events,
  );
  const hasApprovalRequest = currentTrace.events.some(
    (event) => event.type === 'approval_requested',
  );
  const canResolveApproval = execution.status === 'waiting_approval' && hasApprovalRequest;
  const canResume = canManuallyResumeExecution(execution, currentTrace.events);

  const handleApproval = useCallback(
    (approved: boolean): void => {
      try {
        setPendingAction(true);
        workerRef.current?.send({
          type: RUNTIME_INTENTS.approvalResolve,
          requestId: crypto.randomUUID(),
          executionId: execution.id,
          approved,
        });
      } catch (error) {
        setPendingAction(false);
        setActionError(error instanceof Error ? error.message : 'Unable to resolve approval.');
      }
    },
    [execution.id],
  );

  const handleResume = useCallback((): void => {
    try {
      setPendingAction(true);
      workerRef.current?.send({
        type: RUNTIME_INTENTS.simulationResume,
        requestId: crypto.randomUUID(),
        executionId: execution.id,
      });
    } catch (error) {
      setPendingAction(false);
      setActionError(error instanceof Error ? error.message : 'Unable to resume execution.');
    }
  }, [execution.id]);

  return {
    execution,
    currentTrace,
    toolCallCount,
    errorCount,
    durationMs,
    hasApprovalRequest,
    canResolveApproval,
    canResume,
    pendingAction,
    actionError,
    handleApproval,
    handleResume,
    selectedEventId,
    setSelectedEventId,
    expandedEventId,
    setExpandedEventId,
  };
}
