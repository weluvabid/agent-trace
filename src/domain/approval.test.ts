import { describe, expect, it } from 'vitest';
import type { Execution, TraceEvent } from './model';
import { canManuallyResumeExecution, resolveApproval, resumeApprovedExecution } from './approval';

const execution: Execution = {
  id: 'ex_approval_test',
  agentVersionId: 'agent_v1',
  status: 'waiting_approval',
  startedAt: '2026-12-04T10:00:00.000Z',
  isSimulated: true,
};

const events: readonly TraceEvent[] = [
  {
    id: 'approval-request',
    executionId: execution.id,
    sequence: 0,
    timestamp: '2026-12-04T10:00:01.000Z',
    type: 'approval_requested',
    payload: { requestedAction: 'issue_credit', amount: 20 },
  },
];

describe('approval lifecycle', () => {
  it('appends an approval event and moves an approved execution to running', () => {
    const result = resolveApproval(execution, events, true, '2026-12-04T10:00:02.000Z');

    expect(result.execution.status).toBe('running');
    expect(result.events).toHaveLength(2);
    expect(result.events[1]?.type).toBe('approval_resolved');
    expect(events).toHaveLength(1);
  });

  it('completes a rejected approval workflow and records the rejection', () => {
    const result = resolveApproval(execution, events, false, '2026-12-04T10:00:02.000Z');

    expect(result.execution.status).toBe('completed');
    expect(result.execution.completedAt).toBe('2026-12-04T10:00:02.000Z');
    expect(result.events[1]?.payload).toEqual({ approved: false, decision: 'rejected' });
    expect(result.events[2]?.type).toBe('output');
    expect(result.events[2]?.payload).toMatchObject({ decision: 'rejected' });
  });

  it('completes only after an approved execution is explicitly resumed', () => {
    const approved = resolveApproval(execution, events, true, '2026-12-04T10:00:02.000Z');
    const resumed = resumeApprovedExecution(
      approved.execution,
      approved.events,
      '2026-12-04T10:00:03.000Z',
    );

    expect(resumed.execution.status).toBe('completed');
    expect(resumed.execution.completedAt).toBe('2026-12-04T10:00:03.000Z');
    expect(resumed.events.at(-1)?.type).toBe('output');
    expect(approved.events).toHaveLength(2);
  });

  it('rejects duplicate resolution and resume attempts', () => {
    const approved = resolveApproval(execution, events, true, '2026-12-04T10:00:02.000Z');

    expect(() =>
      resolveApproval(approved.execution, approved.events, true, '2026-12-04T10:00:03.000Z'),
    ).toThrow(/waiting_approval/);
    expect(() => resumeApprovedExecution(execution, events, '2026-12-04T10:00:03.000Z')).toThrow(
      /running/,
    );
  });

  it('does not expose manual resume for Groq executions that continue automatically', () => {
    const groqExecution: Execution = {
      ...execution,
      provider: 'groq',
      status: 'running',
    };
    const approved = resolveApproval(execution, events, true, '2026-12-04T10:00:02.000Z');

    expect(canManuallyResumeExecution(groqExecution, approved.events)).toBe(false);
  });

  it('allows manual resume for approved local executions', () => {
    const approved = resolveApproval(execution, events, true, '2026-12-04T10:00:02.000Z');

    expect(canManuallyResumeExecution(approved.execution, approved.events)).toBe(true);
  });

  it('rejects approval when no request exists', () => {
    expect(() => resolveApproval(execution, [], true, '2026-12-04T10:00:02.000Z')).toThrow(
      /approval_requested/,
    );
  });
});
