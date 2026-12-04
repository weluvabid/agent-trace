import type {
  Assertion,
  AssertionResult,
  EvaluationResult,
  EvaluationSuite,
  TraceEvent,
} from '../domain/model';

export class InvalidAssertionError extends Error {
  constructor(readonly assertion: unknown) {
    super('Evaluation suite contains an unsupported or invalid assertion.');
    this.name = 'InvalidAssertionError';
  }
}

function isValidAssertion(assertion: Assertion): boolean {
  switch (assertion.type) {
    case 'required_tool':
    case 'forbidden_tool':
      return assertion.tool.trim().length > 0;
    case 'max_duration':
      return Number.isFinite(assertion.milliseconds) && assertion.milliseconds >= 0;
    case 'required_event':
      return true;
    case 'output_contains':
      return assertion.value.length > 0;
    default:
      return false;
  }
}

function evaluateAssertion(
  assertion: Assertion,
  events: readonly TraceEvent[],
  durationMs: number,
): AssertionResult {
  if (!isValidAssertion(assertion)) {
    throw new InvalidAssertionError(assertion);
  }

  switch (assertion.type) {
    case 'required_tool': {
      const actual = events
        .filter((event) => event.type === 'tool_call')
        .map((event) => String((event.payload as { tool?: unknown }).tool ?? ''));
      const passed = actual.includes(assertion.tool);

      return {
        assertion,
        passed,
        expected: assertion.tool,
        actual: actual.join(', ') || 'No tools called',
      };
    }
    case 'forbidden_tool': {
      const actual = events
        .filter((event) => event.type === 'tool_call')
        .map((event) => String((event.payload as { tool?: unknown }).tool ?? ''));
      const passed = !actual.includes(assertion.tool);

      return {
        assertion,
        passed,
        expected: `Tool "${assertion.tool}" absent`,
        actual: actual.join(', ') || 'No tools called',
      };
    }
    case 'max_duration': {
      const passed = durationMs <= assertion.milliseconds;

      return {
        assertion,
        passed,
        expected: `<= ${assertion.milliseconds} ms`,
        actual: `${durationMs} ms`,
      };
    }
    case 'required_event': {
      const passed = events.some((event) => event.type === assertion.event);

      return {
        assertion,
        passed,
        expected: assertion.event,
        actual: passed ? 'Present' : 'Missing',
      };
    }
    case 'output_contains': {
      const output = events
        .filter((event) => event.type === 'output')
        .map((event) => String((event.payload as { text?: unknown }).text ?? ''))
        .join('\n');
      const passed = output.includes(assertion.value);

      return { assertion, passed, expected: assertion.value, actual: output || 'No output event' };
    }
  }
}

export function evaluateExecution(
  executionId: string,
  suite: EvaluationSuite,
  events: readonly TraceEvent[],
  durationMs: number,
  evaluatedAt = new Date().toISOString(),
): EvaluationResult {
  const assertions = suite.assertions.map((assertion) =>
    evaluateAssertion(assertion, events, durationMs),
  );

  return Object.freeze({
    id: `${executionId}:${suite.id}:v${suite.version}:${evaluatedAt}`,
    executionId,
    suiteId: suite.id,
    suiteVersion: suite.version,
    evaluatedAt,
    passed: assertions.every((result) => result.passed),
    assertions: Object.freeze(assertions),
  });
}
