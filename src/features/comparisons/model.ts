import { getActiveExecutionDuration } from '@/domain/execution-duration';
import { compareEvaluations, compareTraces } from '@/comparison/compare';
import type { EvaluationComparison, TraceComparison } from '@/comparison/compare';
import type { EvaluationSuite, Execution, TraceEvent } from '@/domain/model';
import { evaluateExecution } from '@/evaluation/evaluate';
import type { SimulationRecord } from '@/runtime/contracts';

export interface ComparisonRun {
  readonly agentName: string;
  readonly agentVersion: string;
  readonly agentVersionId: string;
  readonly configurationHash: string;
  readonly execution: Pick<Execution, 'id' | 'status' | 'startedAt'>;
  readonly events: readonly TraceEvent[];
}

export interface VersionComparisonModel {
  readonly baseline: ComparisonRun;
  readonly candidate: ComparisonRun;
  readonly baselineDuration: number;
  readonly candidateDuration: number;
  readonly traceComparison: TraceComparison;
  readonly evaluationComparison: EvaluationComparison;
  readonly passRateDelta: number;
  readonly durationDeltaPercent: number | null;
  readonly hasRegression: boolean;
  readonly durationIncreased: boolean;
}

function toComparisonRun(record: SimulationRecord): ComparisonRun {
  return {
    agentName: record.execution.provider === 'groq' ? 'Groq research agent' : 'Local simulation',
    agentVersion: record.algorithmVersion,
    agentVersionId: record.execution.agentVersionId,
    configurationHash: record.configHash,
    execution: record.execution,
    events: record.events,
  };
}

export function buildVersionComparison(
  suite: EvaluationSuite,
  baselineRecord: SimulationRecord,
  candidateRecord: SimulationRecord,
): VersionComparisonModel {
  const baseline = toComparisonRun(baselineRecord);
  const candidate = toComparisonRun(candidateRecord);
  const baselineDuration =
    getActiveExecutionDuration(
      baselineRecord.execution.startedAt,
      baselineRecord.execution.completedAt,
      baselineRecord.events,
    ) ?? 0;
  const candidateDuration =
    getActiveExecutionDuration(
      candidateRecord.execution.startedAt,
      candidateRecord.execution.completedAt,
      candidateRecord.events,
    ) ?? 0;
  const traceComparison = compareTraces(
    baselineRecord.events,
    candidateRecord.events,
    baselineDuration,
    candidateDuration,
  );
  const evaluationComparison = compareEvaluations(
    evaluateExecution(
      baselineRecord.execution.id,
      suite,
      baselineRecord.events,
      baselineDuration,
      undefined,
      {
        executionStatus: baselineRecord.execution.status,
        agentVersionId: baselineRecord.execution.agentVersionId,
        executionStartedAt: baselineRecord.execution.startedAt,
        executionCompletedAt: baselineRecord.execution.completedAt,
        configHash: baselineRecord.configHash,
        algorithmVersion: baselineRecord.algorithmVersion,
      },
    ),
    evaluateExecution(
      candidateRecord.execution.id,
      suite,
      candidateRecord.events,
      candidateDuration,
      undefined,
      {
        executionStatus: candidateRecord.execution.status,
        agentVersionId: candidateRecord.execution.agentVersionId,
        executionStartedAt: candidateRecord.execution.startedAt,
        executionCompletedAt: candidateRecord.execution.completedAt,
        configHash: candidateRecord.configHash,
        algorithmVersion: candidateRecord.algorithmVersion,
      },
    ),
  );

  return {
    baseline,
    candidate,
    baselineDuration,
    candidateDuration,
    traceComparison,
    evaluationComparison,
    passRateDelta: evaluationComparison.passRateDeltaPercentagePoints,
    durationDeltaPercent: traceComparison.durationDeltaPercent,
    hasRegression: evaluationComparison.regressed.length > 0,
    durationIncreased: traceComparison.durationDeltaMs > 0,
  };
}
