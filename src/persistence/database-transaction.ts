import type { TraceEvent } from '../domain/model';

export const EXECUTIONS = 'executions';
export const TRACE_EVENTS = 'traceEvents';
export const SIMULATION_REQUESTS = 'simulationRequests';

export type ExecutionTransactionStore = 'executions' | 'traceEvents' | 'simulationRequests';

export interface TransactionHandle {
  readonly done: Promise<void>;
  abort(): void;
}

export async function withTransaction<T>(
  transaction: TransactionHandle,
  operation: () => Promise<T>,
): Promise<T> {
  const completion = transaction.done;

  try {
    const result = await operation();

    await completion;

    return result;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // The transaction may already have completed or aborted.
    }

    await completion.catch(() => undefined);
    throw error;
  }
}

export function abortWithError(transaction: TransactionHandle, error: Error): never {
  transaction.abort();
  throw error;
}

export function eventKey(event: TraceEvent): string {
  return `${event.executionId}:${event.sequence.toString().padStart(12, '0')}`;
}

export function persistedEvent(event: TraceEvent) {
  return {
    key: eventKey(event),
    eventId: event.id,
    executionId: event.executionId,
    event,
  };
}
