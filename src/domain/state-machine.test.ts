import { describe, expect, it } from 'vitest';
import { canTransitionExecution, transitionExecution } from './state-machine';

describe('execution state machine', () => {
  it('allows a running execution to wait for approval', () => {
    expect(transitionExecution('running', 'waiting_approval')).toBe('waiting_approval');
  });

  it('does not allow terminal executions to restart', () => {
    expect(canTransitionExecution('completed', 'running')).toBe(false);
    expect(() => transitionExecution('failed', 'running')).toThrow();
  });

  it('allows approval resolution to resume execution', () => {
    expect(transitionExecution('waiting_approval', 'running')).toBe('running');
  });

  it('allows a rejected approval workflow to complete', () => {
    expect(transitionExecution('waiting_approval', 'completed')).toBe('completed');
  });
});
