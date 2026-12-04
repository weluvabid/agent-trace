import type { TraceEvent } from '../domain/model';

export interface TraceComparison {
  readonly baselineEventCount: number;
  readonly candidateEventCount: number;
  readonly addedEventTypes: readonly string[];
  readonly removedEventTypes: readonly string[];
  readonly toolCallsAdded: readonly string[];
  readonly toolCallsRemoved: readonly string[];
  readonly durationDeltaMs: number;
}

function toolNames(events: readonly TraceEvent[]): string[] {
  return events
    .filter((event) => event.type === 'tool_call')
    .map((event) => String((event.payload as { tool?: unknown }).tool ?? 'unknown'));
}

export function compareTraces(
  baseline: readonly TraceEvent[],
  candidate: readonly TraceEvent[],
  baselineDurationMs: number,
  candidateDurationMs: number,
): TraceComparison {
  const baselineTypes = new Set(baseline.map((event) => event.type));
  const candidateTypes = new Set(candidate.map((event) => event.type));
  const baselineTools = toolNames(baseline);
  const candidateTools = toolNames(candidate);

  return {
    baselineEventCount: baseline.length,
    candidateEventCount: candidate.length,
    addedEventTypes: [...candidateTypes].filter((type) => !baselineTypes.has(type)),
    removedEventTypes: [...baselineTypes].filter((type) => !candidateTypes.has(type)),
    toolCallsAdded: candidateTools.filter((tool) => !baselineTools.includes(tool)),
    toolCallsRemoved: baselineTools.filter((tool) => !candidateTools.includes(tool)),
    durationDeltaMs: candidateDurationMs - baselineDurationMs,
  };
}
