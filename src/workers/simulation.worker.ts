/// <reference lib="webworker" />

import { resolveApproval, resumeApprovedExecution } from '../domain/approval';
import { transitionExecution } from '../domain/state-machine';
import { indexedDbExecutionRepository } from '../persistence/repository';
import { putWorkspaceRecord } from '../persistence/workspace';
import { DEFAULT_SIMULATION_CONFIG, validateSimulationConfig } from '../runtime/contracts';
import type { RuntimeCommand, RuntimeMessage, SimulationRecord } from '../runtime/contracts';
import { runtimeCommandSchema } from '../runtime/protocol';
import { simulateExecution } from '../runtime/simulator';

const scope = self as DedicatedWorkerGlobalScope;
const active = new Map<string, boolean>();
const executionOwners = new Map<string, string>();
const workspaceChannel = new BroadcastChannel('agenttrace-workspace');

function post(message: RuntimeMessage): void {
  scope.postMessage(message);
}

function publishRecord(record: SimulationRecord): void {
  post({ type: 'execution.updated', record });
  workspaceChannel.postMessage({ type: 'execution.updated', executionId: record.execution.id });
}

function createRequestError(requestId: string, error: unknown): void {
  post({
    type: 'command.error',
    requestId,
    message: error instanceof Error ? error.message : 'Unknown worker error.',
  });
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => scope.setTimeout(resolve, milliseconds));
}

async function persistRecord(record: SimulationRecord, insert: boolean): Promise<void> {
  if (insert) {
    await indexedDbExecutionRepository.insert(record);
  } else {
    await indexedDbExecutionRepository.update(record);
  }

  publishRecord(record);
}

async function startSimulation(
  command: Extract<RuntimeCommand, { type: 'simulation.start' }>,
): Promise<void> {
  const config = command.config ?? DEFAULT_SIMULATION_CONFIG;
  const batchSize = 4;
  const executionIds: string[] = [];

  active.set(command.requestId, true);

  try {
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
          break;
        }

        current = { ...finalRecord, events: [...finalRecord.events] };
        await persistRecord(current, false);
        executionOwners.delete(current.execution.id);
      }

      post({ type: 'simulation.progress', completed: end, total: config.executionCount });
      await delay(0);
    }

    post({
      type: 'command.accepted',
      requestId: command.requestId,
      executionId: executionIds[0],
    });
  } catch (error) {
    createRequestError(command.requestId, error);
  } finally {
    active.delete(command.requestId);

    for (const [executionId, owner] of executionOwners) {
      if (owner === command.requestId) executionOwners.delete(executionId);
    }
  }
}

async function handleApproval(
  command: Extract<RuntimeCommand, { type: 'approval.resolve' | 'simulation.resume' }>,
): Promise<void> {
  try {
    const record = await indexedDbExecutionRepository.get(command.executionId);

    if (!record) {
      throw new Error(`Execution "${command.executionId}" was not found.`);
    }

    let next: SimulationRecord;

    if (command.type === 'approval.resolve') {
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
      type: 'command.accepted',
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
    post({ type: 'runtime.error', message: 'Malformed worker command.' });

    return;
  }

  const command: RuntimeCommand = parsed.data;

  if (command.type === 'simulation.start') {
    startSimulation(command).catch((error: unknown) => {
      createRequestError(command.requestId, error);
    });

    return;
  }

  if (command.type === 'simulation.cancel') {
    const owner = executionOwners.get(command.executionId);

    if (owner) active.set(owner, false);

    post({
      type: 'command.accepted',
      requestId: command.requestId,
      executionId: command.executionId,
    });

    return;
  }

  handleApproval(command).catch((error: unknown) => {
    createRequestError(command.requestId, error);
  });
};

post({ type: 'runtime.ready' });
