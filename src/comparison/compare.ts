import type { AssertionResult, EvaluationResult, TraceEvent } from '../domain/model';

export interface CountChange {
  readonly value: string;
  readonly baseline: number;
  readonly candidate: number;
  readonly delta: number;
}

export interface TraceComparison {
  readonly baselineEventCount: number;
  readonly candidateEventCount: number;
  readonly eventTypeChanges: readonly CountChange[];
  readonly toolCallChanges: readonly CountChange[];
  readonly durationDeltaMs: number;
  readonly durationDeltaPercent: number | null;
}

export interface AssertionTransition {
  readonly index: number;
  readonly baseline: AssertionResult;
  readonly candidate: AssertionResult;
  readonly status: 'regressed' | 'improved' | 'unchanged';
}

export interface EvaluationComparison {
  readonly regressed: readonly AssertionTransition[];
  readonly improved: readonly AssertionTransition[];
  readonly unchanged: readonly AssertionTransition[];
  readonly baselinePassed: number;
  readonly candidatePassed: number;
  readonly assertionCount: number;
  readonly passRateDeltaPercentagePoints: number;
}

function countValues(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return counts;
}

function countChanges(
  baseline: ReadonlyMap<string, number>,
  candidate: ReadonlyMap<string, number>,
): CountChange[] {
  const keys = [...new Set([...baseline.keys(), ...candidate.keys()])].sort();

  return keys
    .map((value) => {
      const baselineCount = baseline.get(value) ?? 0;
      const candidateCount = candidate.get(value) ?? 0;

      return {
        value,
        baseline: baselineCount,
        candidate: candidateCount,
        delta: candidateCount - baselineCount,
      };
    })
    .filter((change) => change.delta !== 0);
}

function toolName(event: TraceEvent): string | undefined {
  if (event.type !== 'tool_call' || typeof event.payload !== 'object' || event.payload === null) {
    return undefined;
  }

  const tool = (event.payload as { tool?: unknown }).tool;

  return typeof tool === 'string' && tool.trim().length > 0 ? tool : undefined;
}

export function compareTraces(
  baseline: readonly TraceEvent[],
  candidate: readonly TraceEvent[],
  baselineDurationMs: number,
  candidateDurationMs: number,
): TraceComparison {
  if (
    !Number.isFinite(baselineDurationMs) ||
    baselineDurationMs < 0 ||
    !Number.isFinite(candidateDurationMs) ||
    candidateDurationMs < 0
  ) {
    throw new RangeError('Trace comparison durations must be finite, non-negative numbers.');
  }

  const baselineTypes = countValues(baseline.map((event) => event.type));
  const candidateTypes = countValues(candidate.map((event) => event.type));
  const baselineTools = countValues(
    baseline.map(toolName).filter((tool): tool is string => tool !== undefined),
  );
  const candidateTools = countValues(
    candidate.map(toolName).filter((tool): tool is string => tool !== undefined),
  );
  const durationDeltaMs = candidateDurationMs - baselineDurationMs;

  return {
    baselineEventCount: baseline.length,
    candidateEventCount: candidate.length,
    eventTypeChanges: countChanges(baselineTypes, candidateTypes),
    toolCallChanges: countChanges(baselineTools, candidateTools),
    durationDeltaMs,
    durationDeltaPercent:
      baselineDurationMs === 0 ? null : (durationDeltaMs / baselineDurationMs) * 100,
  };
}

function sameAssertion(
  left: AssertionResult['assertion'],
  right: AssertionResult['assertion'],
): boolean {
  if (left.type !== right.type) {
    return false;
  }

  switch (left.type) {
    case 'required_tool':
    case 'forbidden_tool':
      return right.type === left.type && left.tool === right.tool;
    case 'max_duration':
      return right.type === left.type && left.milliseconds === right.milliseconds;
    case 'required_event':
      return right.type === left.type && left.event === right.event;
    case 'output_contains':
      return right.type === left.type && left.value === right.value;
  }
}

export function compareEvaluations(
  baseline: EvaluationResult,
  candidate: EvaluationResult,
): EvaluationComparison {
  if (baseline.suiteId !== candidate.suiteId || baseline.suiteVersion !== candidate.suiteVersion) {
    throw new Error('Evaluation results must use the same evaluation suite version.');
  }

  if (baseline.assertions.length !== candidate.assertions.length) {
    throw new Error('Evaluation results must contain the same assertion count.');
  }

  const transitions = baseline.assertions.map((baselineResult, index) => {
    const candidateResult = candidate.assertions[index];

    if (
      candidateResult === undefined ||
      !sameAssertion(baselineResult.assertion, candidateResult.assertion)
    ) {
      throw new Error('Evaluation assertion order and types must match between results.');
    }

    const status: AssertionTransition['status'] = baselineResult.passed
      ? candidateResult.passed
        ? 'unchanged'
        : 'regressed'
      : candidateResult.passed
        ? 'improved'
        : 'unchanged';

    return { index, baseline: baselineResult, candidate: candidateResult, status };
  });

  const baselinePassed = baseline.assertions.filter((result) => result.passed).length;
  const candidatePassed = candidate.assertions.filter((result) => result.passed).length;
  const assertionCount = baseline.assertions.length;

  return {
    regressed: transitions.filter((transition) => transition.status === 'regressed'),
    improved: transitions.filter((transition) => transition.status === 'improved'),
    unchanged: transitions.filter((transition) => transition.status === 'unchanged'),
    baselinePassed,
    candidatePassed,
    assertionCount,
    passRateDeltaPercentagePoints: ((candidatePassed - baselinePassed) / assertionCount) * 100,
  };
}
