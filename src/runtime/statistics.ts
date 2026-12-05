import { getActiveExecutionDuration } from '@/domain/execution-duration';
import type { TraceEvent } from '@/domain/model';
export interface PopulationStatistics {
  readonly sampleSize: number;
  readonly completed: number;
  readonly failed: number;
  readonly waitingApproval: number;
  readonly completionRate: number;
  readonly failureRate: number;
  readonly meanDurationMs: number;
  readonly medianDurationMs: number;
  readonly p95DurationMs: number;
}

export function percentile(values: readonly number[], quantile: number): number {
  if (!Number.isFinite(quantile) || quantile < 0 || quantile > 1) {
    throw new RangeError('Quantile must be between 0 and 1.');
  }

  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const position = (sorted.length - 1) * quantile;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);

  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function analysePopulation(
  records: readonly {
    execution: { status: string; startedAt: string; completedAt?: string };
    events?: readonly TraceEvent[];
  }[],
): PopulationStatistics {
  const terminalStatuses = new Set(['completed', 'failed', 'cancelled']);
  const durations = records
    .map(({ execution, events = [] }) =>
      terminalStatuses.has(execution.status)
        ? getActiveExecutionDuration(execution.startedAt, execution.completedAt, events)
        : undefined,
    )
    .filter(
      (duration): duration is number =>
        duration !== undefined && Number.isFinite(duration) && duration >= 0,
    );
  const completed = records.filter(({ execution }) => execution.status === 'completed').length;
  const failed = records.filter(({ execution }) => execution.status === 'failed').length;
  const waitingApproval = records.filter(
    ({ execution }) => execution.status === 'waiting_approval',
  ).length;
  const totalDuration = durations.reduce((sum, value) => sum + value, 0);

  return {
    sampleSize: records.length,
    completed,
    failed,
    waitingApproval,
    completionRate: records.length === 0 ? 0 : completed / records.length,
    failureRate: records.length === 0 ? 0 : failed / records.length,
    meanDurationMs: durations.length === 0 ? 0 : totalDuration / durations.length,
    medianDurationMs: percentile(durations, 0.5),
    p95DurationMs: percentile(durations, 0.95),
  };
}

export function wilsonInterval(
  successes: number,
  sampleSize: number,
  z = 1.96,
): readonly [number, number] {
  if (
    !Number.isSafeInteger(successes) ||
    !Number.isSafeInteger(sampleSize) ||
    sampleSize < 0 ||
    successes < 0 ||
    successes > sampleSize ||
    !Number.isFinite(z) ||
    z <= 0
  ) {
    throw new RangeError('Wilson interval inputs are invalid.');
  }

  if (sampleSize === 0) {
    return [0, 1];
  }

  const proportion = successes / sampleSize;
  const denominator = 1 + (z * z) / sampleSize;
  const centre = (proportion + (z * z) / (2 * sampleSize)) / denominator;
  const margin =
    (z / denominator) *
    Math.sqrt(
      (proportion * (1 - proportion)) / sampleSize + (z * z) / (4 * sampleSize * sampleSize),
    );

  return [Math.max(0, centre - margin), Math.min(1, centre + margin)];
}
