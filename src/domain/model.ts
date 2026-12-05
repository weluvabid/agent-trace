export const EXECUTION_STATUSES = [
  'queued',
  'running',
  'waiting_approval',
  'completed',
  'failed',
  'cancelled',
] as const;

export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];

export const TRACE_EVENT_TYPES = [
  'input',
  'planning',
  'context_retrieval',
  'tool_call',
  'tool_result',
  'reasoning_summary',
  'approval_requested',
  'approval_resolved',
  'output',
  'error',
] as const;

export type TraceEventType = (typeof TRACE_EVENT_TYPES)[number];

export interface Agent {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly versions: readonly AgentVersion[];
}

export interface AgentVersion {
  readonly id: string;
  readonly agentId: string;
  readonly version: string;
  readonly configurationHash: string;
  readonly createdAt: string;
}

export type ExecutionProvider = 'local_simulation' | 'groq';

export interface Execution {
  readonly id: string;
  readonly agentVersionId: string;
  readonly status: ExecutionStatus;
  readonly startedAt: string;
  readonly completedAt?: string;
  readonly isSimulated: boolean;
  readonly provider?: ExecutionProvider;
  readonly model?: string;
  readonly promptVersion?: string;
  readonly instructionVersion?: string;
  readonly toolDefinitionVersion?: string;
  readonly providerConfigHash?: string;
  readonly fallbackFromExecutionId?: string;
  readonly fallbackReason?: string;
}

export interface TraceEvent<TPayload = unknown> {
  readonly id: string;
  readonly executionId: string;
  readonly parentEventId?: string;
  readonly sequence: number;
  readonly timestamp: string;
  readonly type: TraceEventType;
  readonly durationMs?: number;
  readonly payload: TPayload;
}

export interface TraceGap {
  readonly fromSequence: number;
  readonly toSequence: number;
}

export interface TraceIntegrityIssue {
  readonly code:
    | 'duplicate_sequence'
    | 'duplicate_event_id'
    | 'invalid_sequence'
    | 'missing_parent'
    | 'invalid_timestamp'
    | 'invalid_duration';
  readonly eventId: string;
  readonly detail: string;
}

export interface ReconstructedTrace {
  readonly events: readonly TraceEvent[];
  readonly gaps: readonly TraceGap[];
  readonly issues: readonly TraceIntegrityIssue[];
}

export type Assertion =
  | { readonly type: 'required_tool'; readonly tool: string }
  | { readonly type: 'max_duration'; readonly milliseconds: number }
  | { readonly type: 'required_event'; readonly event: TraceEventType }
  | { readonly type: 'output_contains'; readonly value: string }
  | { readonly type: 'forbidden_tool'; readonly tool: string };

export interface EvaluationSuite {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly assertions: readonly Assertion[];
}

export interface AssertionResult {
  readonly assertion: Assertion;
  readonly passed: boolean;
  readonly expected: string;
  readonly actual: string;
}

export interface EvaluationResult {
  readonly id: string;
  readonly executionId: string;
  readonly suiteId: string;
  readonly suiteVersion: number;
  readonly evaluatedAt: string;
  readonly passed: boolean;
  readonly assertions: readonly AssertionResult[];
  /** Version of the deterministic evaluator implementation. */
  readonly evaluatorVersion?: string;
  /** Execution identity captured when the evaluation was performed. */
  readonly executionStatus?: ExecutionStatus;
  readonly agentVersionId?: string;
  readonly executionStartedAt?: string;
  readonly executionCompletedAt?: string;
  readonly durationMs?: number;
  readonly configHash?: string;
  readonly algorithmVersion?: string;
  readonly provider?: ExecutionProvider;
  readonly model?: string;
  readonly promptVersion?: string;
  readonly toolDefinitionVersion?: string;
  readonly providerConfigHash?: string;
  /** Stable fingerprint and immutable input snapshots for reproducibility. */
  readonly traceFingerprint?: string;
  readonly suiteSnapshot?: EvaluationSuite;
  readonly traceSnapshot?: readonly TraceEvent[];
}
