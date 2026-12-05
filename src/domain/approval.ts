import type { Execution, ExecutionStatus, TraceEvent } from './model';
import { transitionExecution } from './state-machine';

export interface ApprovalTransition {
  readonly execution: Execution;
  readonly events: readonly TraceEvent[];
}

function nextSequence(events: readonly TraceEvent[]): number {
  const sequence = events.reduce((maximum, event) => Math.max(maximum, event.sequence), -1) + 1;

  if (!Number.isSafeInteger(sequence)) {
    throw new Error(
      'Cannot append an approval event because the next sequence is not a safe integer.',
    );
  }

  return sequence;
}

function assertUniqueEventId(events: readonly TraceEvent[], id: string): void {
  if (events.some((event) => event.id === id)) {
    throw new Error(`Approval event "${id}" already exists.`);
  }
}

/**
 * Resolves a pending human approval without mutating the original execution or trace.
 * Approval is an append-only event; a rejection completes the workflow without performing the action.
 */
export function resolveApproval(
  execution: Execution,
  events: readonly TraceEvent[],
  approved: boolean,
  timestamp: string,
): ApprovalTransition {
  if (execution.status !== 'waiting_approval') {
    throw new Error(
      `Approval can only be resolved while waiting_approval; received "${execution.status}".`,
    );
  }

  const request = [...events]
    .reverse()
    .find((event) => event.executionId === execution.id && event.type === 'approval_requested');

  if (!request) {
    throw new Error('Cannot resolve approval because the trace has no approval_requested event.');
  }

  const id = `${execution.id}:approval-resolved`;

  assertUniqueEventId(events, id);

  const resolution: TraceEvent = {
    id,
    executionId: execution.id,
    sequence: nextSequence(events),
    timestamp,
    type: 'approval_resolved',
    parentEventId: request.id,
    payload: { approved, decision: approved ? 'approved' : 'rejected' },
  };

  const nextStatus: ExecutionStatus = approved ? 'running' : 'completed';
  const nextEvents = [...events, resolution];

  if (!approved) {
    const outputId = `${execution.id}:approval-rejected-output`;

    assertUniqueEventId(nextEvents, outputId);
    nextEvents.push({
      id: outputId,
      executionId: execution.id,
      sequence: nextSequence(nextEvents),
      timestamp,
      type: 'output',
      parentEventId: resolution.id,
      payload: {
        text: 'The requested action was rejected and was not performed.',
        decision: 'rejected',
      },
    });
  }

  return {
    execution: {
      ...execution,
      status: transitionExecution(execution.status, nextStatus),
      ...(approved ? {} : { completedAt: timestamp }),
    },
    events: nextEvents,
  };
}

/**
 * Completes the deterministic resumed-run simulation after an approved request.
 */
export function resumeApprovedExecution(
  execution: Execution,
  events: readonly TraceEvent[],
  timestamp: string,
): ApprovalTransition {
  if (execution.status !== 'running') {
    throw new Error(`Only a running execution can resume; received "${execution.status}".`);
  }

  const resolution = [...events]
    .reverse()
    .find((event) => event.executionId === execution.id && event.type === 'approval_resolved');
  const payload = resolution?.payload;

  if (
    !resolution ||
    typeof payload !== 'object' ||
    payload === null ||
    !('approved' in payload) ||
    payload.approved !== true
  ) {
    throw new Error('Execution cannot resume without an approved resolution event.');
  }

  const id = `${execution.id}:resumed-output`;

  assertUniqueEventId(events, id);

  const output: TraceEvent = {
    id,
    executionId: execution.id,
    sequence: nextSequence(events),
    timestamp,
    type: 'output',
    parentEventId: resolution.id,
    payload: { text: 'The requested credit was issued after human approval.', simulated: true },
  };

  return {
    execution: {
      ...execution,
      status: transitionExecution(execution.status, 'completed'),
      completedAt: timestamp,
    },
    events: [...events, output],
  };
}

/**
 * Groq executions resume inside their original worker continuation after approval.
 * Only deterministic local executions require an explicit manual resume command.
 */
export function canManuallyResumeExecution(
  execution: Execution,
  events: readonly TraceEvent[],
): boolean {
  if (execution.provider === 'groq' || execution.status !== 'running') return false;

  return events.some(
    (event) =>
      event.executionId === execution.id &&
      event.type === 'approval_resolved' &&
      typeof event.payload === 'object' &&
      event.payload !== null &&
      'approved' in event.payload &&
      event.payload.approved === true,
  );
}
