import { RUNTIME_INTENTS } from '@/config/intents';
import type { RuntimeCommand, RuntimeMessage, SimulationRecord } from './contracts';
import {
  failRunningExecutionAfterWorkerCrash,
  finishSimulationRequest,
  indexedDbExecutionRepository,
} from '../persistence/repository';

export type RuntimeMessageHandler = (message: RuntimeMessage) => void;

export class SimulationWorkerClient {
  private readonly worker: Worker;
  private readonly listeners = new Set<RuntimeMessageHandler>();
  private disposed = false;
  private readonly activeExecutionIds = new Set<string>();
  private readonly activeRequestIds = new Set<string>();

  constructor() {
    this.worker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), {
      type: 'module',
      name: 'agenttrace-simulation',
    });
    this.worker.addEventListener('message', this.handleMessage);
    this.worker.addEventListener('error', this.handleError);
  }

  private readonly handleMessage = (event: MessageEvent<RuntimeMessage>): void => {
    if (event.data.type === RUNTIME_INTENTS.executionUpdated) {
      this.trackExecution(event.data.record);
    } else if (
      (event.data.type === RUNTIME_INTENTS.commandAccepted ||
        event.data.type === RUNTIME_INTENTS.commandError) &&
      this.activeRequestIds.has(event.data.requestId)
    ) {
      this.activeRequestIds.delete(event.data.requestId);
    }

    for (const listener of this.listeners) {
      listener(event.data);
    }
  };

  private trackExecution(record: SimulationRecord): void {
    if (record.execution.status === 'running') {
      this.activeExecutionIds.add(record.execution.id);
    } else {
      this.activeExecutionIds.delete(record.execution.id);
    }
  }

  private async finalizeWorkerCrash(message: string): Promise<void> {
    const executionIds = [...this.activeExecutionIds];
    let hasUnfinalizedRunningExecution = false;

    await Promise.all(
      executionIds.map(async (executionId) => {
        try {
          const changed = await failRunningExecutionAfterWorkerCrash(executionId, message);
          const record = await indexedDbExecutionRepository.get(executionId);

          if (record?.execution.status === 'running') {
            hasUnfinalizedRunningExecution = true;

            return;
          }

          if (changed && record) {
            this.trackExecution(record);
            const update: RuntimeMessage = { type: RUNTIME_INTENTS.executionUpdated, record };

            for (const listener of this.listeners) listener(update);
          }
        } catch {
          hasUnfinalizedRunningExecution = true;
          // Lease-based recovery remains the fallback if the main thread cannot persist.
        }
      }),
    );

    if (hasUnfinalizedRunningExecution) return;

    await Promise.all(
      [...this.activeRequestIds].map(async (requestId) => {
        try {
          await finishSimulationRequest(requestId, 'failed', message);
        } catch {
          // A missing request claim or unavailable database is already surfaced by the worker.
        } finally {
          this.activeRequestIds.delete(requestId);
        }
      }),
    );
  }

  private readonly handleError = (event: ErrorEvent): void => {
    const message: RuntimeMessage = {
      type: RUNTIME_INTENTS.runtimeError,
      message: event.message || 'Simulation worker failed unexpectedly.',
    };

    for (const listener of this.listeners) {
      listener(message);
    }

    void this.finalizeWorkerCrash(message.message).catch(() => {
      // Lease-based recovery remains the fallback if finalisation itself fails.
    });
  };

  subscribe(listener: RuntimeMessageHandler): () => void {
    if (this.disposed) {
      throw new Error('Simulation worker client has been disposed.');
    }

    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  send(command: RuntimeCommand): void {
    if (this.disposed) {
      throw new Error('Simulation worker client has been disposed.');
    }

    if (command.type === RUNTIME_INTENTS.simulationStart) {
      this.activeRequestIds.add(command.requestId);
    }

    this.worker.postMessage(command);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.worker.removeEventListener('message', this.handleMessage);
    this.worker.removeEventListener('error', this.handleError);
    this.worker.terminate();
    void this.finalizeWorkerCrash(
      'Simulation worker was stopped before the request completed.',
    ).catch(() => {
      // Lease-based recovery remains the fallback if finalisation itself fails.
    });
    this.listeners.clear();
  }
}
