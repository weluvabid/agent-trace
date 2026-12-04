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
