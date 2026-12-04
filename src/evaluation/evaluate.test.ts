import { describe, expect, it } from 'vitest';
import { evaluateExecution, InvalidEvaluationInputError } from './evaluate';
import type { EvaluationSuite, TraceEvent } from '../domain/model';

const events: TraceEvent[] = [
  {
    id: '1',
    executionId: 'ex_1',
    sequence: 0,
    timestamp: '2026-12-04T10:00:00Z',
    type: 'tool_call',
    payload: { tool: 'search_knowledge_base' },
  },
  {
    id: '2',
    executionId: 'ex_1',
    sequence: 1,
    timestamp: '2026-12-04T10:00:01Z',
    type: 'output',
    payload: { text: 'The refund policy allows prorated refunds.' },
  },
];

describe('deterministic evaluation', () => {
  it('evaluates assertions against trace evidence', () => {
    const suite: EvaluationSuite = {
      id: 'suite_1',
      version: 2,
      name: 'Refund policy',
      assertions: [
        { type: 'required_tool', tool: 'search_knowledge_base' },
        { type: 'output_contains', value: 'prorated refunds' },
        { type: 'max_duration', milliseconds: 2500 },
      ],
    };
    const result = evaluateExecution('ex_1', suite, events, 1800, '2026-12-04T10:01:00Z');

    expect(result.passed).toBe(true);
    expect(result.suiteVersion).toBe(2);
  });

  it('fails explicitly when a required event is absent', () => {
    const suite: EvaluationSuite = {
      id: 'suite_2',
      version: 1,
      name: 'Approval required',
      assertions: [{ type: 'required_event', event: 'approval_requested' }],
    };
    const result = evaluateExecution('ex_1', suite, events, 1800);

    expect(result.passed).toBe(false);
    expect(result.assertions[0]?.actual).toBe('Missing');
  });
});

it('rejects invalid execution durations instead of producing misleading results', () => {
  const suite: EvaluationSuite = {
    id: 'suite_duration',
    version: 1,
    name: 'Duration validation',
    assertions: [{ type: 'max_duration', milliseconds: 1000 }],
  };

  expect(() => evaluateExecution('ex_1', suite, events, Number.NaN)).toThrow(
    InvalidEvaluationInputError,
  );
});

it('treats malformed tool payloads as absent evidence', () => {
  const suite: EvaluationSuite = {
    id: 'suite_payload',
    version: 1,
    name: 'Payload validation',
    assertions: [{ type: 'required_tool', tool: 'search_knowledge_base' }],
  };
  const malformedEvents: TraceEvent[] = [
    {
      id: 'malformed',
      executionId: 'ex_1',
      sequence: 0,
      timestamp: '2026-12-04T10:00:00Z',
      type: 'tool_call',
      payload: null,
    },
  ];

  const result = evaluateExecution('ex_1', suite, malformedEvents, 100);

  expect(result.passed).toBe(false);
  expect(result.assertions[0]?.actual).toBe('No tools called');
});

it('captures immutable suite and trace provenance for reproducible evaluations', () => {
  const suite: EvaluationSuite = {
    id: 'suite_snapshot',
    version: 4,
    name: 'Snapshot checks',
    assertions: [{ type: 'required_event', event: 'output' }],
  };
  const result = evaluateExecution('ex_1', suite, events, 1200, '2026-12-04T10:02:00Z', {
    executionStatus: 'failed',
    agentVersionId: 'agent_v2',
    executionStartedAt: '2026-12-04T10:00:00Z',
    executionCompletedAt: '2026-12-04T10:00:01.200Z',
    configHash: 'config_123',
    algorithmVersion: 'sim-v2',
  });

  expect(result.evaluatorVersion).toBe('deterministic-v1');
  expect(result.executionStatus).toBe('failed');
  expect(result.agentVersionId).toBe('agent_v2');
  expect(result.executionStartedAt).toBe('2026-12-04T10:00:00Z');
  expect(result.executionCompletedAt).toBe('2026-12-04T10:00:01.200Z');
  expect(result.durationMs).toBe(1200);
  expect(result.configHash).toBe('config_123');
  expect(result.algorithmVersion).toBe('sim-v2');
  expect(result.traceFingerprint).toMatch(/^[a-f0-9]{16}$/);
  expect(result.suiteSnapshot).toEqual(suite);
  expect(result.traceSnapshot).toEqual(events);
  expect(Object.isFrozen(result.suiteSnapshot)).toBe(true);
  expect(Object.isFrozen(result.traceSnapshot)).toBe(true);
});

it('rejects evaluation of an execution that is not terminal', () => {
  const suite: EvaluationSuite = {
    id: 'suite_incomplete',
    version: 1,
    name: 'Incomplete execution',
    assertions: [{ type: 'required_event', event: 'output' }],
  };

  expect(() =>
    evaluateExecution('ex_1', suite, events, 1200, undefined, {
      executionStatus: 'waiting_approval',
      agentVersionId: 'agent_v1',
    }),
  ).toThrow(InvalidEvaluationInputError);
});

it('rejects evaluation suites that exceed the assertion limit', () => {
  const suite: EvaluationSuite = {
    id: 'suite_too_large',
    version: 1,
    name: 'Oversized suite',
    assertions: Array.from({ length: 26 }, () => ({
      type: 'required_event' as const,
      event: 'output' as const,
    })),
  };

  expect(() => evaluateExecution('ex_1', suite, events, 1200)).toThrow(InvalidEvaluationInputError);
});
