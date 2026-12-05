import { TRACE_EVENT_TYPES } from '../domain/model';
import type {
  Assertion,
  AssertionResult,
  EvaluationResult,
  EvaluationSuite,
  ExecutionProvider,
  ExecutionStatus,
  TraceEvent,
} from '../domain/model';

export interface EvaluationContext {
  readonly executionStatus: ExecutionStatus;
  readonly agentVersionId: string;
  readonly executionStartedAt?: string;
  readonly executionCompletedAt?: string;
  readonly configHash?: string;
  readonly algorithmVersion?: string;
  readonly provider?: ExecutionProvider;
  readonly model?: string;
  readonly promptVersion?: string;
  readonly toolDefinitionVersion?: string;
  readonly providerConfigHash?: string;
}

export const EVALUATOR_VERSION = 'deterministic-v1';
export const MAX_EVALUATION_ASSERTIONS = 25;

function canonicalValue(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalValue).join(',')}]`;
  }

  if (typeof value === 'object' && value !== null) {
    const record = value as unknown as Record<string, unknown>;

    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalValue(record[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value) ?? 'null';
}

/** Non-cryptographic, deterministic fingerprint for identifying an exact trace snapshot. */
function freezeSnapshot<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) {
    return value;
  }

  Object.freeze(value);

  for (const nested of Object.values(value as unknown as Record<string, unknown>)) {
    freezeSnapshot(nested);
  }

  return value;
}

function fingerprintTrace(events: readonly TraceEvent[]): string {
  const canonical = canonicalValue(
    [...events].sort(
      (left, right) => left.sequence - right.sequence || left.id.localeCompare(right.id),
    ),
  );
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;

  for (let index = 0; index < canonical.length; index += 1) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(canonical.charCodeAt(index))) * prime);
  }

  return hash.toString(16).padStart(16, '0');
}

export class InvalidAssertionError extends Error {
  constructor(readonly assertion: unknown) {
    super('Evaluation suite contains an unsupported or invalid assertion.');
    this.name = 'InvalidAssertionError';
  }
}

export class InvalidEvaluationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidEvaluationInputError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function payloadString(payload: unknown, key: string): string | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }

  const value = payload[key];

  return typeof value === 'string' ? value : undefined;
}

function isValidAssertion(assertion: Assertion): boolean {
  if (!isRecord(assertion) || typeof assertion.type !== 'string') {
    return false;
  }

  switch (assertion.type) {
    case 'required_tool':
    case 'forbidden_tool':
      return typeof assertion.tool === 'string' && assertion.tool.trim().length > 0;
    case 'max_duration':
      return (
        typeof assertion.milliseconds === 'number' &&
        Number.isFinite(assertion.milliseconds) &&
        assertion.milliseconds >= 0
      );
    case 'required_event':
      return (
        typeof assertion.event === 'string' &&
        TRACE_EVENT_TYPES.includes(assertion.event as (typeof TRACE_EVENT_TYPES)[number])
      );
    case 'output_contains':
      return typeof assertion.value === 'string' && assertion.value.length > 0;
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
        .map((event) => payloadString(event.payload, 'tool'))
        .filter((tool): tool is string => tool !== undefined);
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
        .map((event) => payloadString(event.payload, 'tool'))
        .filter((tool): tool is string => tool !== undefined);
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
        .map((event) => payloadString(event.payload, 'text'))
        .filter((text): text is string => text !== undefined)
        .join('\\n');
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
  context: EvaluationContext = { executionStatus: 'completed', agentVersionId: 'unknown' },
): EvaluationResult {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new InvalidEvaluationInputError(
      'Execution duration must be a finite, non-negative number.',
    );
  }

  if (
    !suite.id.trim() ||
    !suite.name.trim() ||
    !Number.isSafeInteger(suite.version) ||
    suite.version < 1
  ) {
    throw new InvalidEvaluationInputError('Evaluation suite identity and version are invalid.');
  }

  if (!Array.isArray(suite.assertions) || suite.assertions.length === 0) {
    throw new InvalidEvaluationInputError('Evaluation suite must contain at least one assertion.');
  }

  if (suite.assertions.length > MAX_EVALUATION_ASSERTIONS) {
    throw new InvalidEvaluationInputError(
      `Evaluation suite cannot contain more than ${MAX_EVALUATION_ASSERTIONS} assertions.`,
    );
  }

  if (events.some((event) => event.executionId !== executionId)) {
    throw new InvalidEvaluationInputError(
      'Every trace event must belong to the evaluated execution.',
    );
  }

  if (!Number.isFinite(Date.parse(evaluatedAt))) {
    throw new InvalidEvaluationInputError('Evaluation timestamp must be a valid date.');
  }

  if (!context.agentVersionId.trim()) {
    throw new InvalidEvaluationInputError('Agent version identity is required.');
  }

  if (!['completed', 'failed', 'cancelled'].includes(context.executionStatus)) {
    throw new InvalidEvaluationInputError('Only terminal executions can be evaluated.');
  }

  const assertions = suite.assertions.map((assertion) =>
    evaluateAssertion(structuredClone(assertion), events, durationMs),
  );
  const suiteSnapshot = freezeSnapshot<EvaluationSuite>({
    ...suite,
    assertions: suite.assertions.map((assertion) => ({ ...assertion })),
  });
  const traceSnapshot = freezeSnapshot(events.map((event) => structuredClone(event)));
  const frozenAssertions = freezeSnapshot(assertions);

  return Object.freeze({
    id: `${executionId}:${suite.id}:v${suite.version}:${evaluatedAt}:${crypto.randomUUID()}`,
    executionId,
    suiteId: suite.id,
    suiteVersion: suite.version,
    evaluatedAt,
    passed: assertions.every((result) => result.passed),
    assertions: frozenAssertions,
    evaluatorVersion: EVALUATOR_VERSION,
    executionStatus: context.executionStatus,
    agentVersionId: context.agentVersionId,
    ...(context.executionStartedAt ? { executionStartedAt: context.executionStartedAt } : {}),
    ...(context.executionCompletedAt ? { executionCompletedAt: context.executionCompletedAt } : {}),
    durationMs,
    ...(context.configHash ? { configHash: context.configHash } : {}),
    ...(context.algorithmVersion ? { algorithmVersion: context.algorithmVersion } : {}),
    ...(context.provider ? { provider: context.provider } : {}),
    ...(context.model ? { model: context.model } : {}),
    ...(context.promptVersion ? { promptVersion: context.promptVersion } : {}),
    ...(context.toolDefinitionVersion
      ? { toolDefinitionVersion: context.toolDefinitionVersion }
      : {}),
    ...(context.providerConfigHash ? { providerConfigHash: context.providerConfigHash } : {}),
    traceFingerprint: fingerprintTrace(traceSnapshot),
    suiteSnapshot,
    traceSnapshot,
  });
}
