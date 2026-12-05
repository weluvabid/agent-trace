import type { ExecutionStatus } from './model';

const TRANSITIONS: Readonly<Record<ExecutionStatus, readonly ExecutionStatus[]>> = {
  queued: ['running', 'cancelled'],
  running: ['waiting_approval', 'completed', 'failed', 'cancelled'],
  waiting_approval: ['running', 'completed', 'failed', 'cancelled'],
  completed: [],
  failed: [],
  cancelled: [],
};

export class InvalidExecutionTransitionError extends Error {
  constructor(
    readonly from: ExecutionStatus,
    readonly to: ExecutionStatus,
  ) {
    super(`Execution cannot transition from "${from}" to "${to}".`);
    this.name = 'InvalidExecutionTransitionError';
  }
}

export function canTransitionExecution(from: ExecutionStatus, to: ExecutionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function transitionExecution(
  current: ExecutionStatus,
  next: ExecutionStatus,
): ExecutionStatus {
  if (!canTransitionExecution(current, next)) {
    throw new InvalidExecutionTransitionError(current, next);
  }

  return next;
}
