import { RUNTIME_INTENTS } from '@/config/intents';
import type { RuntimeCommand, RuntimeMessage, SimulationRecord } from './contracts';
import {
  failRunningExecutionAfterWorkerCrash,
  finishSimulationRequest,
  indexedDbExecutionRepository,
} from '../persistence/repository';

export type RuntimeMessageHandler = (message: RuntimeMessage) => void;

const clients = new Set<SimulationWorkerClient>();
const activeExecutionIds = new Set<string>();
const activeRequestIds = new Set<string>();
let sharedWorker: Worker | null = null;
let crashFinalization: Promise<void> | null = null;

function notifyClients(message: RuntimeMessage): void {
  for (const client of clients) client.notify(message);
}

function trackExecution(record: SimulationRecord): void {
  if (record.execution.status === 'running') {
    activeExecutionIds.add(record.execution.id);
  } else {
    activeExecutionIds.delete(record.execution.id);
  }
}

async function finalizeWorkerCrash(message: string): Promise<void> {
  if (crashFinalization) return crashFinalization;

  crashFinalization = (async () => {
    const executionIds = [...activeExecutionIds];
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
            trackExecution(record);
            notifyClients({ type: RUNTIME_INTENTS.executionUpdated, record });
          }
        } catch {
          hasUnfinalizedRunningExecution = true;
        }
      }),
    );

    if (hasUnfinalizedRunningExecution) return;

    await Promise.all(
      [...activeRequestIds].map(async (requestId) => {
        try {
          await finishSimulationRequest(requestId, 'failed', message);
        } catch {
          // The durable execution record remains the source of truth.
        } finally {
          activeRequestIds.delete(requestId);
        }
      }),
    );
  })().finally(() => {
    crashFinalization = null;
  });

  return crashFinalization;
}

function createWorker(): Worker {
  const worker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), {
    type: 'module',
    name: 'agenttrace-simulation',
  });

  worker.addEventListener('message', (event: MessageEvent<RuntimeMessage>) => {
    const message = event.data;

    if (message.type === RUNTIME_INTENTS.executionUpdated) {
      trackExecution(message.record);
    } else if (
      (message.type === RUNTIME_INTENTS.commandAccepted ||
        message.type === RUNTIME_INTENTS.commandError) &&
      activeRequestIds.has(message.requestId)
    ) {
      activeRequestIds.delete(message.requestId);
    }

    notifyClients(message);
  });

  worker.addEventListener('error', (event: ErrorEvent) => {
    const message = event.message || 'Simulation worker failed unexpectedly.';

    notifyClients({ type: RUNTIME_INTENTS.runtimeError, message });

    if (sharedWorker === worker) sharedWorker = null;

    void finalizeWorkerCrash(message).catch(() => {
      // Lease-based recovery remains the fallback if finalisation cannot complete.
    });
  });

  return worker;
}

function getWorker(): Worker {
  sharedWorker ??= createWorker();

  return sharedWorker;
}

export class SimulationWorkerClient {
  private readonly listeners = new Set<RuntimeMessageHandler>();
  private disposed = false;

  constructor() {
    clients.add(this);
    void getWorker();
  }

  notify(message: RuntimeMessage): void {
    if (this.disposed) return;

    for (const listener of this.listeners) listener(message);
  }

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
      activeRequestIds.add(command.requestId);
    }

    getWorker().postMessage(command);
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    clients.delete(this);
    this.listeners.clear();
    // The worker is shared by the workspace and execution inspector. Disposing
    // a view must not terminate an in-flight agent or discard its approval waiter.
  }
}
