/// <reference lib="webworker" />

import { WORKSPACE_CHANNEL } from '@/config/channels';
import { RUNTIME_INTENTS } from '@/config/intents';

import { resolveApproval, resumeApprovedExecution } from '../domain/approval';
import { transitionExecution } from '../domain/state-machine';
import {
  claimSimulationRequest,
  finishSimulationRequest,
  indexedDbExecutionRepository,
} from '../persistence/repository';
import { withExecutionLock } from '../persistence/ownership';
import { putWorkspaceRecord } from '../persistence/workspace';
import { DEFAULT_SIMULATION_CONFIG, validateSimulationConfig } from '../runtime/contracts';
import type { RuntimeCommand, RuntimeMessage, SimulationRecord } from '../runtime/contracts';
import { runtimeCommandSchema } from '../runtime/protocol';
import { simulateExecution } from '../runtime/simulator';

const scope = self as DedicatedWorkerGlobalScope;
const active = new Map<string, boolean>();
const executionOwners = new Map<string, string>();
const activeRecords = new Map<string, SimulationRecord>();
const workspaceChannel = new BroadcastChannel(WORKSPACE_CHANNEL);

function post(message: RuntimeMessage): void {
  scope.postMessage(message);
}

function publishRecord(record: SimulationRecord): void {
  post({ type: RUNTIME_INTENTS.executionUpdated, record });
  workspaceChannel.postMessage({
    type: RUNTIME_INTENTS.executionUpdated,
    executionId: record.execution.id,
  });
}

function createRequestError(requestId: string, error: unknown): void {
  post({
    type: RUNTIME_INTENTS.commandError,
    requestId,
    message: error instanceof Error ? error.message : 'Unknown worker error.',
  });
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => scope.setTimeout(resolve, milliseconds));
}

async function persistRecord(record: SimulationRecord, insert: boolean): Promise<void> {
  const ownerRequestId = executionOwners.get(record.execution.id);
  const persisted: SimulationRecord =
    record.execution.status === 'running'
      ? {
          ...record,
          workerLease: {
            requestId: ownerRequestId ?? 'unknown',
            heartbeatAt: new Date().toISOString(),
          },
        }
      : (() => {
          const { workerLease: _workerLease, ...terminalRecord } = record;

          return terminalRecord;
        })();

  if (insert) {
    await indexedDbExecutionRepository.insert(persisted, ownerRequestId);
  } else {
    await indexedDbExecutionRepository.update(persisted, ownerRequestId);
  }

  if (persisted.execution.status === 'running') {
    if (ownerRequestId) activeRecords.set(ownerRequestId, persisted);
  } else if (ownerRequestId) {
    activeRecords.delete(ownerRequestId);
  }

  publishRecord(persisted);
}

async function failInterruptedRecord(requestId: string, cause: unknown): Promise<void> {
  const record = activeRecords.get(requestId);

  if (!record || record.execution.status !== 'running') return;

  const completedAt = new Date().toISOString();
  const event = {
    id: `${record.execution.id}:worker-error:${requestId}`,
    executionId: record.execution.id,
    sequence: record.events.length,
    timestamp: completedAt,
    type: 'error' as const,
    payload: {
      code: 'WORKER_EXECUTION_FAILED',
      retryable: true,
      message:
        cause instanceof Error ? cause.message : 'The simulation worker failed unexpectedly.',
    },
  };
  const failed: SimulationRecord = {
    ...record,
    execution: {
      ...record.execution,
      status: transitionExecution(record.execution.status, 'failed'),
      completedAt,
    },
    events: [...record.events, event],
  };

  await persistRecord(failed, false);
}

async function startSimulation(
  command: Extract<RuntimeCommand, { type: typeof RUNTIME_INTENTS.simulationStart }>,
): Promise<void> {
  const config = command.config ?? DEFAULT_SIMULATION_CONFIG;
  const batchSize = 4;
  const executionIds: string[] = [];
  let completedCount = 0;

  if (active.has(command.requestId)) {
    return;
  }

  try {
    const claim = await claimSimulationRequest(command.requestId);

    if (!claim.claimed) {
      post({
        type: RUNTIME_INTENTS.commandAccepted,
        requestId: command.requestId,
        executionId: claim.existing?.executionIds[0],
      });

      return;
    }

    active.set(command.requestId, true);
    validateSimulationConfig(config);

    for (let offset = 0; offset < config.executionCount; offset += batchSize) {
      if (!active.get(command.requestId)) break;

      const end = Math.min(config.executionCount, offset + batchSize);

      for (let index = offset; index < end; index += 1) {
        if (!active.get(command.requestId)) break;

        const finalRecord = simulateExecution(
          command.input,
          config,
          index,
          `ex_${crypto.randomUUID()}`,
        );

        let wasCancelled = false;

        await withExecutionLock(finalRecord.execution.id, async () => {
          executionOwners.set(finalRecord.execution.id, command.requestId);
          await putWorkspaceRecord('agents', {
            id: 'agent_local_simulation',
            name: 'Local simulation agent',
            description: 'Rule-based agent policy used by the deterministic browser simulator.',
          });
          await putWorkspaceRecord('agentVersions', {
            id: 'agent_local_simulation_v1',
            agentId: 'agent_local_simulation',
            version: '1.0.0',
            configurationHash: finalRecord.configHash,
            createdAt: finalRecord.execution.startedAt,
          });
          await putWorkspaceRecord('simulationConfigs', {
            id: finalRecord.configHash,
            config,
            algorithmVersion: finalRecord.algorithmVersion,
            createdAt: finalRecord.execution.startedAt,
          });

          let current: SimulationRecord = {
            ...finalRecord,
            execution: {
              ...finalRecord.execution,
              status: 'running',
              completedAt: undefined,
            },
            events: [],
          };

          await persistRecord(current, true);
          executionIds.push(current.execution.id);

          const eventBatchSize = 3;

          for (
            let eventOffset = 0;
            eventOffset < finalRecord.events.length;
            eventOffset += eventBatchSize
          ) {
            if (!active.get(command.requestId)) break;

            const batch = finalRecord.events.slice(eventOffset, eventOffset + eventBatchSize);
            const simulatedDelay = batch.reduce((total, event) => {
              const duration =
                event.durationMs === undefined
                  ? 16
                  : Math.max(12, Math.min(180, event.durationMs * 0.08));

              return total + duration;
            }, 0);

            await delay(simulatedDelay);
            current = { ...current, events: [...current.events, ...batch] };
            await persistRecord(current, false);
          }

          if (!active.get(command.requestId)) {
            const cancelledAt = new Date().toISOString();
            const cancellationEvent = {
              id: `${current.execution.id}:cancelled`,
              executionId: current.execution.id,
              sequence: current.events.length,
              timestamp: cancelledAt,
              type: 'error' as const,
              payload: { code: 'SIMULATION_CANCELLED', retryable: false },
            };

            current = {
              ...current,
              execution: {
                ...current.execution,
                status: transitionExecution(current.execution.status, 'cancelled'),
                completedAt: cancelledAt,
              },
              events: [...current.events, cancellationEvent],
            };
            await persistRecord(current, false);
            completedCount += 1;
            wasCancelled = true;

            return;
          }

          current = { ...finalRecord, events: [...finalRecord.events] };
          await persistRecord(current, false);
          executionOwners.delete(current.execution.id);
          completedCount += 1;
        });

        if (wasCancelled) break;
      }

      post({
        type: RUNTIME_INTENTS.simulationProgress,
        completed: completedCount,
        total: config.executionCount,
      });
      await delay(0);
    }

    await finishSimulationRequest(command.requestId, 'completed');
    post({
      type: RUNTIME_INTENTS.commandAccepted,
      requestId: command.requestId,
      executionId: executionIds[0],
    });
  } catch (error) {
    try {
      await failInterruptedRecord(command.requestId, error);
    } catch (persistenceError) {
      createRequestError(command.requestId, persistenceError);
    }

    if (active.has(command.requestId)) {
      try {
        await finishSimulationRequest(
          command.requestId,
          'failed',
          error instanceof Error ? error.message : 'Unknown simulation failure.',
        );
      } catch (persistenceError) {
        createRequestError(command.requestId, persistenceError);
      }
    }

    createRequestError(command.requestId, error);
  } finally {
    active.delete(command.requestId);

    activeRecords.delete(command.requestId);

    for (const [executionId, owner] of executionOwners) {
      if (owner === command.requestId) executionOwners.delete(executionId);
    }
  }
}

async function handleApproval(
  command: Extract<
    RuntimeCommand,
    { type: typeof RUNTIME_INTENTS.approvalResolve | typeof RUNTIME_INTENTS.simulationResume }
  >,
): Promise<void> {
  try {
    const record = await indexedDbExecutionRepository.get(command.executionId);

    if (!record) {
      throw new Error(`Execution "${command.executionId}" was not found.`);
    }

    let next: SimulationRecord;

    if (command.type === RUNTIME_INTENTS.approvalResolve) {
      const result = resolveApproval(
        record.execution,
        record.events,
        command.approved,
        new Date().toISOString(),
      );

      next = { ...record, execution: result.execution, events: result.events };
    } else {
      const result = resumeApprovedExecution(
        record.execution,
        record.events,
        new Date().toISOString(),
      );

      next = { ...record, execution: result.execution, events: result.events };
    }

    await indexedDbExecutionRepository.update(next);
    publishRecord(next);
    post({
      type: RUNTIME_INTENTS.commandAccepted,
      requestId: command.requestId,
      executionId: command.executionId,
    });
  } catch (error) {
    createRequestError(command.requestId, error);
  }
}

scope.onmessage = (event: MessageEvent<RuntimeCommand>) => {
  const parsed = runtimeCommandSchema.safeParse(event.data);

  if (!parsed.success) {
    post({ type: RUNTIME_INTENTS.runtimeError, message: 'Malformed worker command.' });

    return;
  }

  const command: RuntimeCommand = parsed.data;

  if (command.type === RUNTIME_INTENTS.simulationStart) {
    startSimulation(command).catch((error: unknown) => {
      createRequestError(command.requestId, error);
    });

    return;
  }

  if (command.type === RUNTIME_INTENTS.simulationCancel) {
    const owner = executionOwners.get(command.executionId);

    if (!owner) {
      createRequestError(
        command.requestId,
        new Error('Execution is no longer active or cannot be cancelled.'),
      );

      return;
    }

    active.set(owner, false);
    post({
      type: RUNTIME_INTENTS.commandAccepted,
      requestId: command.requestId,
      executionId: command.executionId,
    });

    return;
  }

  handleApproval(command).catch((error: unknown) => {
    createRequestError(command.requestId, error);
  });
};

post({ type: RUNTIME_INTENTS.runtimeReady });
