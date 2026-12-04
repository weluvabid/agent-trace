import type { RuntimeCommand, RuntimeMessage } from './contracts';

export type RuntimeMessageHandler = (message: RuntimeMessage) => void;

export class SimulationWorkerClient {
  private readonly worker: Worker;
  private readonly listeners = new Set<RuntimeMessageHandler>();
  private disposed = false;

  constructor() {
    this.worker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), {
      type: 'module',
      name: 'agenttrace-simulation',
    });
    this.worker.addEventListener('message', this.handleMessage);
    this.worker.addEventListener('error', this.handleError);
  }

  private readonly handleMessage = (event: MessageEvent<RuntimeMessage>): void => {
    for (const listener of this.listeners) {
      listener(event.data);
    }
  };

  private readonly handleError = (event: ErrorEvent): void => {
    const message: RuntimeMessage = {
      type: 'runtime.error',
      message: event.message || 'Simulation worker failed unexpectedly.',
    };

    for (const listener of this.listeners) {
      listener(message);
    }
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
    this.listeners.clear();
  }
}
