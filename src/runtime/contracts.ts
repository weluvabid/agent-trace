import type { RUNTIME_INTENTS } from '@/config/intents';
import type { Execution, TraceEvent } from '../domain/model';

export interface RetryPolicy {
  readonly maxRetries: number;
  readonly baseDelayMs: number;
}

export interface BehaviourConfig {
  readonly toolFailureProbability: number;
  readonly approvalProbability: number;
  readonly meanToolLatencyMs: number;
  readonly latencySigma: number;
  readonly environmentDegradationProbability: number;
  readonly retryPolicy: RetryPolicy;
}

export interface SimulationConfig {
  readonly seed: number;
  readonly executionCount: number;
  readonly maxSteps: number;
  readonly behaviour: BehaviourConfig;
}

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = Object.freeze({
  seed: 48291,
  executionCount: 1,
  maxSteps: 24,
  behaviour: {
    toolFailureProbability: 0.08,
    approvalProbability: 0,
    meanToolLatencyMs: 420,
    latencySigma: 0.65,
    environmentDegradationProbability: 0.04,
    retryPolicy: { maxRetries: 2, baseDelayMs: 150 },
  },
});

export interface SimulationRecord {
  readonly execution: Execution;
  /** Present only while a worker owns a running execution. Refreshed on every durable checkpoint. */
  readonly workerLease?: { readonly requestId: string; readonly heartbeatAt: string };
  readonly events: readonly TraceEvent[];
  readonly seed: number;
  readonly algorithmVersion: string;
  readonly configHash: string;
}

export type RuntimeCommand =
  | {
      readonly type: typeof RUNTIME_INTENTS.simulationStart;
      readonly requestId: string;
      readonly config: SimulationConfig;
      readonly input: string;
      readonly provider?: 'local_simulation' | 'groq';
    }
  | {
      readonly type: typeof RUNTIME_INTENTS.simulationCancel;
      readonly requestId: string;
      readonly executionId: string;
    }
  | {
      readonly type: typeof RUNTIME_INTENTS.approvalResolve;
      readonly requestId: string;
      readonly executionId: string;
      readonly approved: boolean;
    }
  | {
      readonly type: typeof RUNTIME_INTENTS.simulationResume;
      readonly requestId: string;
      readonly executionId: string;
    };

export type RuntimeMessage =
  | { readonly type: typeof RUNTIME_INTENTS.runtimeReady }
  | {
      readonly type: typeof RUNTIME_INTENTS.commandAccepted;
      readonly requestId: string;
      readonly executionId?: string;
    }
  | {
      readonly type: typeof RUNTIME_INTENTS.cancelRequested;
      readonly requestId: string;
      readonly executionId: string;
    }
  | { readonly type: typeof RUNTIME_INTENTS.executionUpdated; readonly record: SimulationRecord }
  | {
      readonly type: typeof RUNTIME_INTENTS.providerFallback;
      readonly failedExecutionId: string;
      readonly fallbackExecutionId: string;
      readonly reason: string;
    }
  | {
      readonly type: typeof RUNTIME_INTENTS.simulationProgress;
      readonly completed: number;
      readonly total: number;
    }
  | {
      readonly type: typeof RUNTIME_INTENTS.commandError;
      readonly requestId: string;
      readonly message: string;
    }
  | { readonly type: typeof RUNTIME_INTENTS.runtimeError; readonly message: string };

export function validateSimulationConfig(config: SimulationConfig): void {
  const { behaviour } = config;
  const probabilities = [
    behaviour.toolFailureProbability,
    behaviour.approvalProbability,
    behaviour.environmentDegradationProbability,
  ];

  if (!Number.isSafeInteger(config.seed) || config.seed < 0 || config.seed > 0xffff_ffff) {
    throw new RangeError('Seed must be an unsigned 32-bit integer.');
  }

  if (
    !Number.isSafeInteger(config.executionCount) ||
    config.executionCount < 1 ||
    config.executionCount > 1_000
  ) {
    throw new RangeError('Execution count must be between 1 and 1,000.');
  }

  if (!Number.isSafeInteger(config.maxSteps) || config.maxSteps < 1 || config.maxSteps > 100) {
    throw new RangeError('Maximum steps must be between 1 and 100.');
  }

  if (probabilities.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
    throw new RangeError('Behaviour probabilities must be between 0 and 1.');
  }

  if (
    !Number.isFinite(behaviour.meanToolLatencyMs) ||
    behaviour.meanToolLatencyMs <= 0 ||
    behaviour.meanToolLatencyMs > 60_000
  ) {
    throw new RangeError('Mean tool latency must be positive.');
  }

  if (
    !Number.isFinite(behaviour.latencySigma) ||
    behaviour.latencySigma < 0 ||
    behaviour.latencySigma > 2
  ) {
    throw new RangeError('Latency sigma must be non-negative.');
  }

  if (
    !Number.isSafeInteger(behaviour.retryPolicy.maxRetries) ||
    behaviour.retryPolicy.maxRetries < 0 ||
    behaviour.retryPolicy.maxRetries > 10
  ) {
    throw new RangeError('Maximum retries must be between 0 and 10.');
  }

  if (
    !Number.isFinite(behaviour.retryPolicy.baseDelayMs) ||
    behaviour.retryPolicy.baseDelayMs < 0 ||
    behaviour.retryPolicy.baseDelayMs > 60_000
  ) {
    throw new RangeError('Retry base delay must be non-negative.');
  }
}

export interface ExecutionViewModel {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly execution: Execution;
  readonly events: readonly TraceEvent[];
}
