import { describe, expect, it } from 'vitest';
import type { ExecutionViewModel } from '@/runtime/contracts';
import {
  createAssertion,
  evaluationSuiteKey,
  getExecutionDuration,
  getHistoryPageItems,
  isAssertionValid,
} from './model';

describe('evaluation feature model', () => {
  it('creates valid defaults for every supported assertion type', () => {
    const types = [
      'required_tool',
      'forbidden_tool',
      'required_event',
      'max_duration',
      'output_contains',
    ] as const;

    for (const type of types) {
      expect(isAssertionValid(createAssertion(type))).toBe(true);
    }
  });

  it('rejects blank tool and output assertions', () => {
    expect(isAssertionValid({ type: 'required_tool', tool: '  ' })).toBe(false);
    expect(isAssertionValid({ type: 'output_contains', value: '  ' })).toBe(false);
  });

  it('calculates duration only for completed executions with valid timestamps', () => {
    const execution: ExecutionViewModel = {
      id: 'exec_1',
      title: 'Execution',
      description: 'Test',
      execution: {
        id: 'exec_1',
        agentVersionId: 'agent@1',
        status: 'completed',
        startedAt: '2026-12-04T10:00:00.000Z',
        completedAt: '2026-12-04T10:00:02.500Z',
        isSimulated: true,
      },
      events: [],
    };

    expect(getExecutionDuration(execution)).toBe(2_500);
    expect(
      getExecutionDuration({
        ...execution,
        execution: { ...execution.execution, status: 'running', completedAt: undefined },
      }),
    ).toBeUndefined();
  });

  it('builds stable history suite keys and compact page ranges', () => {
    expect(
      evaluationSuiteKey({
        id: 'result_1',
        executionId: 'exec_1',
        suiteId: 'quality',
        suiteVersion: 3,
        evaluatedAt: '2026-12-04T10:00:00.000Z',
        passed: true,
        assertions: [],
      }),
    ).toBe('quality:v3');

    expect(getHistoryPageItems(5, 12)).toEqual([1, 2, 'ellipsis', 4, 5, 6, 'ellipsis', 11, 12]);
  });
});
