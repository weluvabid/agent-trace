import { RUNTIME_INTENTS } from '@/config/intents';
import { resolveApproval, resumeApprovedExecution } from '../../domain/approval';
import { transitionExecution } from '../../domain/state-machine';
import type { TraceEvent } from '../../domain/model';
import { createGroqExecution, GroqProviderUnavailableError } from '../../runtime/groq-agent';
import type { GroqAgentResult } from '../../runtime/groq-agent';
import type {
  RuntimeCommand,
  RuntimeMessage,
  SimulationConfig,
  SimulationRecord,
} from '../../runtime/contracts';
import { DEFAULT_SIMULATION_CONFIG, validateSimulationConfig } from '../../runtime/contracts';

type WorkspaceStoreName = 'agents' | 'agentVersions' | 'simulationConfigs';

type WorkspaceMetadataRecord =
  | {
      readonly id: string;
      readonly name: string;
      readonly description: string;
    }
  | {
      readonly id: string;
      readonly agentId: string;
      readonly version: string;
      readonly configurationHash: string;
      readonly createdAt: string;
    }
  | {
      readonly id: string;
      readonly config: SimulationConfig;
      readonly algorithmVersion: string;
      readonly createdAt: string;
    };

interface SimulationExecutionRepository {
  get(executionId: string): Promise<SimulationRecord | undefined>;
  insert(record: SimulationRecord, requestId?: string): Promise<void>;
  update(record: SimulationRecord, requestId?: string): Promise<void>;
}

interface ClaimedSimulationRequest {
  readonly executionIds: readonly string[];
}

export interface SimulationCoordinatorDependencies {
  readonly claimRequest: (
    requestId: string,
  ) => Promise<{ readonly claimed: boolean; readonly existing?: ClaimedSimulationRequest }>;
  readonly finishRequest: (
    requestId: string,
    status: 'completed' | 'failed',
    error?: string,
  ) => Promise<void>;
  readonly repository: SimulationExecutionRepository;
  readonly heartbeatExecution?: (
    executionId: string,
    requestId: string,
    heartbeatAt: string,
  ) => Promise<boolean>;
  readonly withExecutionLock: <T>(executionId: string, task: () => Promise<T>) => Promise<T>;
  readonly putWorkspaceRecord: (
    storeName: WorkspaceStoreName,
    record: WorkspaceMetadataRecord,
  ) => Promise<void>;
  readonly simulate: (
    input: string,
    config: SimulationConfig,
    executionIndex: number,
    executionId?: string,
  ) => SimulationRecord;
  readonly simulateGroq?: (
    input: string,
    config: SimulationConfig,
    executionId: string,
    signal: AbortSignal,
    onEvent: (event: TraceEvent) => Promise<void>,
    requestApproval: (details: { reason: string; requestedAction: string }) => Promise<boolean>,
  ) => Promise<GroqAgentResult>;
  readonly send: (message: RuntimeMessage) => void;
  readonly delay: (milliseconds: number) => Promise<void>;
  readonly now: () => string;
  readonly createExecutionId: () => string;
}

/**
 * Coordinates simulation requests independently of the Web Worker transport.
 * Browser-specific messaging, timers, and persistence implementations are
 * supplied through dependencies at the worker boundary.
 */
export class SimulationCoordinator {
  private readonly activeRequests = new Map<string, boolean>();
  private readonly executionOwners = new Map<string, string>();
  private readonly activeRecords = new Map<string, SimulationRecord>();
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly pendingGroqApprovals = new Map<string, (approved: boolean) => void>();

  constructor(private readonly dependencies: SimulationCoordinatorDependencies) {}

  /** Requests cancellation for executions explicitly selected by the workspace user. */
  async stopExecutions(executionIds: readonly string[]): Promise<void> {
    for (const executionId of new Set(executionIds)) {
      const owner = this.executionOwners.get(executionId);

      if (owner) {
        // Only the owning worker can interrupt the in-flight provider request.
        // The worker persists the terminal state from its normal cancellation path.
        this.activeRequests.set(owner, false);
        this.abortControllers.get(owner)?.abort();
        continue;
      }

      const existing = await this.dependencies.repository.get(executionId);

      // A running execution without a local owner belongs to another tab/worker.
      // Never queue behind its execution lock: the owner receives this same
      // BroadcastChannel message and is responsible for aborting and committing.
      if (!existing || existing.execution.status === 'running') continue;

      if (existing.execution.status !== 'waiting_approval') continue;

      await this.dependencies.withExecutionLock(executionId, async () => {
        const record = await this.dependencies.repository.get(executionId);

        if (!record || record.execution.status !== 'waiting_approval') {
          return;
        }

        const timestamp = this.dependencies.now();
        const event: TraceEvent = {
          id: `${executionId}:cancelled-by-user`,
          executionId,
          sequence: record.events.length,
          timestamp,
          type: 'error',
          payload: { code: 'SIMULATION_CANCELLED', retryable: false, source: 'workspace_stop' },
        };
        const cancelled: SimulationRecord = {
          ...record,
          execution: {
            ...record.execution,
            status: transitionExecution(record.execution.status, 'cancelled'),
            completedAt: timestamp,
          },
          events: [...record.events, event],
        };

        await this.dependencies.repository.update(cancelled);
        this.post({ type: RUNTIME_INTENTS.executionUpdated, record: cancelled });
      });
    }
  }

  handle(command: RuntimeCommand): Promise<void> {
    if (command.type === RUNTIME_INTENTS.simulationStart) {
      return this.startSimulation(command);
    }

    if (command.type === RUNTIME_INTENTS.simulationCancel) {
      this.cancelSimulation(command);

      return Promise.resolve();
    }

    return this.handleApproval(command);
  }

  private post(message: RuntimeMessage): void {
    this.dependencies.send(message);
  }

  private createRequestError(requestId: string, error: unknown): void {
    this.post({
      type: RUNTIME_INTENTS.commandError,
      requestId,
      message: error instanceof Error ? error.message : 'Unknown worker error.',
    });
  }

  private async persistRecord(record: SimulationRecord, insert: boolean): Promise<void> {
    const ownerRequestId = this.executionOwners.get(record.execution.id);
    const persisted: SimulationRecord =
      record.execution.status === 'running' || record.execution.status === 'waiting_approval'
        ? {
            ...record,
            workerLease: {
              requestId: ownerRequestId ?? 'unknown',
              heartbeatAt: this.dependencies.now(),
            },
          }
        : (() => {
            const { workerLease: _workerLease, ...terminalRecord } = record;

            return terminalRecord;
          })();

    if (insert) {
      await this.dependencies.repository.insert(persisted, ownerRequestId);
    } else {
      await this.dependencies.repository.update(persisted, ownerRequestId);
    }

    if (
      persisted.execution.status === 'running' ||
      persisted.execution.status === 'waiting_approval'
    ) {
      if (ownerRequestId) this.activeRecords.set(ownerRequestId, persisted);
    } else if (ownerRequestId) {
      this.activeRecords.delete(ownerRequestId);
    }

    this.post({ type: RUNTIME_INTENTS.executionUpdated, record: persisted });
  }

  private async failInterruptedRecord(requestId: string, cause: unknown): Promise<void> {
    const record = this.activeRecords.get(requestId);

    if (!record || record.execution.status !== 'running') return;

    const completedAt = this.dependencies.now();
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

    await this.persistRecord(failed, false);
  }

  private async cancelInterruptedRecord(requestId: string): Promise<void> {
    const record = this.activeRecords.get(requestId);

    if (
      !record ||
      (record.execution.status !== 'running' && record.execution.status !== 'waiting_approval')
    ) {
      return;
    }

    const completedAt = this.dependencies.now();
    const event = {
      id: `${record.execution.id}:cancelled:${requestId}`,
      executionId: record.execution.id,
      sequence: record.events.length,
      timestamp: completedAt,
      type: 'error' as const,
      payload: { code: 'SIMULATION_CANCELLED', retryable: false },
    };
    const cancelled: SimulationRecord = {
      ...record,
      execution: {
        ...record.execution,
        status: transitionExecution(record.execution.status, 'cancelled'),
        completedAt,
      },
      events: [...record.events, event],
    };

    await this.persistRecord(cancelled, false);
  }

  private async executeGroqRequest(
    command: Extract<RuntimeCommand, { type: typeof RUNTIME_INTENTS.simulationStart }>,
    config: SimulationConfig,
    executionId: string,
  ): Promise<string> {
    if (!this.dependencies.simulateGroq) {
      throw new Error('Groq execution is not configured in this runtime.');
    }

    const startedAt = this.dependencies.now();
    const metadata = createGroqExecution(executionId, config, startedAt);
    let current: SimulationRecord = { ...metadata, events: [] };
    const controller = new AbortController();

    this.executionOwners.set(executionId, command.requestId);
    this.abortControllers.set(command.requestId, controller);

    await this.dependencies.putWorkspaceRecord('agents', {
      id: 'agent_groq',
      name: 'Groq research agent',
      description: 'LLM-driven agent using Groq inference and local fixture-backed tools.',
    });
    await this.dependencies.putWorkspaceRecord('agentVersions', {
      id: metadata.execution.agentVersionId,
      agentId: 'agent_groq',
      version: metadata.configHash,
      configurationHash: metadata.configHash,
      createdAt: startedAt,
    });
    await this.dependencies.putWorkspaceRecord('simulationConfigs', {
      id: metadata.configHash,
      config,
      algorithmVersion: metadata.algorithmVersion,
      createdAt: startedAt,
    });
    await this.persistRecord(current, true);

    const heartbeatTimer = setInterval(() => {
      const heartbeat = this.dependencies.heartbeatExecution;

      if (heartbeat) {
        void heartbeat(executionId, command.requestId, this.dependencies.now()).catch(
          () => undefined,
        );
      }
    }, 15_000);

    let result: GroqAgentResult;

    try {
      result = await this.dependencies.simulateGroq(
        command.input,
        config,
        executionId,
        controller.signal,
        async (event) => {
          if (controller.signal.aborted || !this.activeRequests.get(command.requestId)) {
            throw new DOMException('Execution cancelled.', 'AbortError');
          }

          const persistedEvent: TraceEvent = {
            ...event,
            sequence: current.events.length,
          };

          current = { ...current, events: [...current.events, persistedEvent] };
          await this.persistRecord(current, false);
        },
        async (details) => {
          if (controller.signal.aborted || !this.activeRequests.get(command.requestId)) {
            throw new DOMException('Execution cancelled.', 'AbortError');
          }

          const requestedAt = this.dependencies.now();
          const requestEvent: TraceEvent = {
            id: `${executionId}:approval-requested:${current.events.length}`,
            executionId,
            sequence: current.events.length,
            timestamp: requestedAt,
            type: 'approval_requested',
            payload: { ...details, provider: 'groq' },
          };

          current = {
            ...current,
            execution: {
              ...current.execution,
              status: transitionExecution(current.execution.status, 'waiting_approval'),
            },
            events: [...current.events, requestEvent],
          };
          await this.persistRecord(current, false);

          const approved = await new Promise<boolean>((resolve) => {
            const settle = (decision: boolean): void => {
              controller.signal.removeEventListener('abort', onAbort);
              resolve(decision);
            };
            const onAbort = (): void => settle(false);

            this.pendingGroqApprovals.set(executionId, settle);
            controller.signal.addEventListener('abort', onAbort, { once: true });

            if (controller.signal.aborted) settle(false);
          });

          this.pendingGroqApprovals.delete(executionId);

          if (controller.signal.aborted || !this.activeRequests.get(command.requestId)) {
            throw new DOMException('Execution cancelled.', 'AbortError');
          }

          const resolvedAt = this.dependencies.now();
          const resolution: TraceEvent = {
            id: `${executionId}:approval-resolved:${current.events.length}`,
            executionId,
            sequence: current.events.length,
            timestamp: resolvedAt,
            type: 'approval_resolved',
            parentEventId: requestEvent.id,
            payload: { approved, decision: approved ? 'approved' : 'rejected' },
          };

          current = {
            ...current,
            execution: {
              ...current.execution,
              status: transitionExecution(current.execution.status, 'running'),
            },
            events: [...current.events, resolution],
          };
          await this.persistRecord(current, false);

          return approved;
        },
      );
    } finally {
      clearInterval(heartbeatTimer);
    }

    if (controller.signal.aborted || !this.activeRequests.get(command.requestId)) {
      throw new DOMException('Execution cancelled.', 'AbortError');
    }

    const completedAt = this.dependencies.now();

    current = {
      ...current,
      execution: {
        ...current.execution,
        status: 'completed',
        completedAt,
        model: result.model,
      },
    };
    await this.persistRecord(current, false);
    this.executionOwners.delete(executionId);

    return executionId;
  }

  private async startSimulation(
    command: Extract<RuntimeCommand, { type: typeof RUNTIME_INTENTS.simulationStart }>,
  ): Promise<void> {
    const config = command.config ?? DEFAULT_SIMULATION_CONFIG;
    const batchSize = 4;
    const executionIds: string[] = [];
    let completedCount = 0;

    if (this.activeRequests.has(command.requestId)) return;

    try {
      const claim = await this.dependencies.claimRequest(command.requestId);

      if (!claim.claimed) {
        this.post({
          type: RUNTIME_INTENTS.commandAccepted,
          requestId: command.requestId,
          executionId: claim.existing?.executionIds[0],
        });

        return;
      }

      this.activeRequests.set(command.requestId, true);
      validateSimulationConfig(config);

      if (command.provider === 'groq') {
        const executionId = this.dependencies.createExecutionId();
        let acceptedExecutionId = executionId;

        try {
          await this.dependencies.withExecutionLock(executionId, async () =>
            this.executeGroqRequest(command, config, executionId),
          );
        } catch (error) {
          const aborted = this.abortControllers.get(command.requestId)?.signal.aborted;

          if (!(error instanceof GroqProviderUnavailableError) || aborted) throw error;

          await this.failInterruptedRecord(command.requestId, error);
          const fallbackExecutionId = this.dependencies.createExecutionId();
          const simulated = this.dependencies.simulate(
            command.input,
            config,
            0,
            fallbackExecutionId,
          );
          const fallbackRecord: SimulationRecord = {
            ...simulated,
            execution: {
              ...simulated.execution,
              provider: 'local_simulation',
              isSimulated: true,
              fallbackFromExecutionId: executionId,
              fallbackReason: error.message.slice(0, 240),
            },
          };

          this.executionOwners.set(fallbackExecutionId, command.requestId);
          await this.dependencies.putWorkspaceRecord('agents', {
            id: 'agent_local_simulation',
            name: 'Local simulation agent',
            description: 'Rule-based agent policy used by the deterministic browser simulator.',
          });
          await this.dependencies.putWorkspaceRecord('agentVersions', {
            id: 'agent_local_simulation_v1_1',
            agentId: 'agent_local_simulation',
            version: '1.1.0',
            configurationHash: fallbackRecord.configHash,
            createdAt: fallbackRecord.execution.startedAt,
          });
          await this.dependencies.putWorkspaceRecord('simulationConfigs', {
            id: fallbackRecord.configHash,
            config,
            algorithmVersion: fallbackRecord.algorithmVersion,
            createdAt: fallbackRecord.execution.startedAt,
          });
          await this.persistRecord(fallbackRecord, true);
          acceptedExecutionId = fallbackExecutionId;
          executionIds.push(fallbackExecutionId);
          this.post({
            type: RUNTIME_INTENTS.providerFallback,
            failedExecutionId: executionId,
            fallbackExecutionId,
            reason: error.message,
          });
        }

        if (executionIds.length === 0) executionIds.push(executionId);

        completedCount = 1;
        await this.dependencies.finishRequest(command.requestId, 'completed');
        this.post({
          type: RUNTIME_INTENTS.simulationProgress,
          completed: completedCount,
          total: 1,
        });
        this.post({
          type: RUNTIME_INTENTS.commandAccepted,
          requestId: command.requestId,
          executionId: acceptedExecutionId,
        });

        return;
      }

      for (let offset = 0; offset < config.executionCount; offset += batchSize) {
        if (!this.activeRequests.get(command.requestId)) break;

        const end = Math.min(config.executionCount, offset + batchSize);

        for (let index = offset; index < end; index += 1) {
          if (!this.activeRequests.get(command.requestId)) break;

          const finalRecord = this.dependencies.simulate(
            command.input,
            config,
            index,
            this.dependencies.createExecutionId(),
          );

          let wasCancelled = false;

          await this.dependencies.withExecutionLock(finalRecord.execution.id, async () => {
            this.executionOwners.set(finalRecord.execution.id, command.requestId);
            await this.dependencies.putWorkspaceRecord('agents', {
              id: 'agent_local_simulation',
              name: 'Local simulation agent',
              description: 'Rule-based agent policy used by the deterministic browser simulator.',
            });
            await this.dependencies.putWorkspaceRecord('agentVersions', {
              id: 'agent_local_simulation_v1_1',
              agentId: 'agent_local_simulation',
              version: '1.1.0',
              configurationHash: finalRecord.configHash,
              createdAt: finalRecord.execution.startedAt,
            });
            await this.dependencies.putWorkspaceRecord('simulationConfigs', {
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

            await this.persistRecord(current, true);
            executionIds.push(current.execution.id);

            const eventBatchSize = 3;

            for (
              let eventOffset = 0;
              eventOffset < finalRecord.events.length;
              eventOffset += eventBatchSize
            ) {
              if (!this.activeRequests.get(command.requestId)) break;

              const batch = finalRecord.events.slice(eventOffset, eventOffset + eventBatchSize);
              const simulatedDelay = batch.reduce((total, event) => {
                const duration =
                  event.durationMs === undefined
                    ? 16
                    : Math.max(12, Math.min(180, event.durationMs * 0.08));

                return total + duration;
              }, 0);

              await this.dependencies.delay(simulatedDelay);
              current = { ...current, events: [...current.events, ...batch] };
              await this.persistRecord(current, false);
            }

            if (!this.activeRequests.get(command.requestId)) {
              const cancelledAt = this.dependencies.now();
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
              await this.persistRecord(current, false);
              completedCount += 1;
              wasCancelled = true;

              return;
            }

            current = { ...finalRecord, events: [...finalRecord.events] };
            await this.persistRecord(current, false);
            this.executionOwners.delete(current.execution.id);
            completedCount += 1;
          });

          if (wasCancelled) break;
        }

        this.post({
          type: RUNTIME_INTENTS.simulationProgress,
          completed: completedCount,
          total: config.executionCount,
        });
        await this.dependencies.delay(0);
      }

      await this.dependencies.finishRequest(command.requestId, 'completed');
      this.post({
        type: RUNTIME_INTENTS.commandAccepted,
        requestId: command.requestId,
        executionId: executionIds[0],
      });
    } catch (error) {
      try {
        if (this.abortControllers.get(command.requestId)?.signal.aborted) {
          await this.cancelInterruptedRecord(command.requestId);
        } else {
          await this.failInterruptedRecord(command.requestId, error);
        }
      } catch (persistenceError) {
        this.createRequestError(command.requestId, persistenceError);
      }

      if (this.activeRequests.has(command.requestId)) {
        try {
          await this.dependencies.finishRequest(
            command.requestId,
            'failed',
            error instanceof Error ? error.message : 'Unknown simulation failure.',
          );
        } catch (persistenceError) {
          this.createRequestError(command.requestId, persistenceError);
        }
      }

      if (this.abortControllers.get(command.requestId)?.signal.aborted) {
        this.post({ type: RUNTIME_INTENTS.commandAccepted, requestId: command.requestId });
      } else {
        this.createRequestError(command.requestId, error);
      }
    } finally {
      this.activeRequests.delete(command.requestId);
      this.activeRecords.delete(command.requestId);
      this.abortControllers.delete(command.requestId);

      for (const [executionId, owner] of this.executionOwners) {
        if (owner === command.requestId) this.pendingGroqApprovals.delete(executionId);
      }

      for (const [executionId, owner] of this.executionOwners) {
        if (owner === command.requestId) this.executionOwners.delete(executionId);
      }
    }
  }

  private cancelSimulation(
    command: Extract<RuntimeCommand, { type: typeof RUNTIME_INTENTS.simulationCancel }>,
  ): void {
    const owner = this.executionOwners.get(command.executionId);

    if (!owner) {
      this.createRequestError(
        command.requestId,
        new Error('Execution is no longer active or cannot be cancelled.'),
      );

      return;
    }

    this.activeRequests.set(owner, false);
    this.post({
      type: RUNTIME_INTENTS.cancelRequested,
      requestId: command.requestId,
      executionId: command.executionId,
    });
    this.abortControllers.get(owner)?.abort();
  }

  private async handleApproval(
    command: Extract<
      RuntimeCommand,
      { type: typeof RUNTIME_INTENTS.approvalResolve | typeof RUNTIME_INTENTS.simulationResume }
    >,
  ): Promise<void> {
    try {
      const pendingApproval = this.pendingGroqApprovals.get(command.executionId);

      if (command.type === RUNTIME_INTENTS.approvalResolve && pendingApproval) {
        this.pendingGroqApprovals.delete(command.executionId);
        pendingApproval(command.approved);

        return;
      }

      const record = await this.dependencies.repository.get(command.executionId);

      if (!record) {
        throw new Error(`Execution "${command.executionId}" was not found.`);
      }

      if (
        command.type === RUNTIME_INTENTS.approvalResolve &&
        record.execution.provider === 'groq'
      ) {
        throw new Error('The Groq approval continuation is no longer active.');
      }

      // Groq approvals resume inside the original worker continuation. A manual resume
      // command must not fabricate a successful result for a provider execution.
      if (
        command.type === RUNTIME_INTENTS.simulationResume &&
        record.execution.provider === 'groq'
      ) {
        this.post({
          type: RUNTIME_INTENTS.commandAccepted,
          requestId: command.requestId,
          executionId: command.executionId,
        });

        return;
      }

      const timestamp = this.dependencies.now();
      const result =
        command.type === RUNTIME_INTENTS.approvalResolve
          ? resolveApproval(record.execution, record.events, command.approved, timestamp)
          : resumeApprovedExecution(record.execution, record.events, timestamp);
      const next: SimulationRecord = {
        ...record,
        execution: result.execution,
        events: result.events,
      };

      await this.dependencies.repository.update(next);
      this.post({ type: RUNTIME_INTENTS.executionUpdated, record: next });
      this.post({
        type: RUNTIME_INTENTS.commandAccepted,
        requestId: command.requestId,
        executionId: command.executionId,
      });
    } catch (error) {
      this.createRequestError(command.requestId, error);
    }
  }
}
