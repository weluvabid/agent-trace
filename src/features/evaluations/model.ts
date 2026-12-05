import {
  formatToolName,
  formatTraceEventType,
} from '@/lib/observability-labels';
import type {
  Assertion,
  EvaluationResult,
  ExecutionStatus,
  TraceEventType,
} from '@/domain/model';
import type { ExecutionViewModel } from '@/runtime/contracts';

export type AssertionType = Assertion['type'];

export const ASSERTION_TYPES: readonly AssertionType[] = [
  'required_tool',
  'forbidden_tool',
  'required_event',
  'max_duration',
  'output_contains',
];

export const EVENT_TYPES: readonly TraceEventType[] = [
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
];

export const EVALUATION_STATUSES = ['passed', 'failed'] as const;
export const TERMINAL_EXECUTION_STATUSES = new Set<ExecutionStatus>([
  'completed',
  'failed',
  'cancelled',
]);

export function createAssertion(type: AssertionType): Assertion {
  switch (type) {
    case 'required_tool':
      return { type, tool: 'search_knowledge_base' };
    case 'forbidden_tool':
      return { type, tool: 'delete_account' };
    case 'required_event':
      return { type, event: 'output' };
    case 'max_duration':
      return { type, milliseconds: 5_000 };
    case 'output_contains':
      return { type, value: 'required phrase' };
  }
}

export function isAssertionValid(assertion: Assertion): boolean {
  switch (assertion.type) {
    case 'required_tool':
    case 'forbidden_tool':
      return assertion.tool.trim().length > 0;
    case 'required_event':
      return EVENT_TYPES.includes(assertion.event);
    case 'max_duration':
      return Number.isFinite(assertion.milliseconds) && assertion.milliseconds >= 0;
    case 'output_contains':
      return assertion.value.trim().length > 0;
  }
}

export function assertionValue(assertion: Assertion): string {
  switch (assertion.type) {
    case 'required_tool':
    case 'forbidden_tool':
      return formatToolName(assertion.tool);
    case 'required_event':
      return formatTraceEventType(assertion.event);
    case 'max_duration':
      return `${assertion.milliseconds} ms`;
    case 'output_contains':
      return assertion.value;
  }
}

export function getExecutionDuration(
  scenario: ExecutionViewModel,
): number | undefined {
  const { completedAt, status } = scenario.execution;

  if (!TERMINAL_EXECUTION_STATUSES.has(status) || !completedAt) {
    return undefined;
  }

  const duration =
    Date.parse(completedAt) - Date.parse(scenario.execution.startedAt);

  return Number.isFinite(duration) && duration >= 0 ? duration : undefined;
}

export function formatEvaluationTimestamp(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export interface EvaluationHistoryRow {
  readonly id: string;
  readonly result: EvaluationResult;
  readonly status: 'passed' | 'failed';
  readonly executionId: string;
  readonly suite: string;
  readonly suiteVersion: number;
  readonly assertionScore: string;
  readonly agentVersion: string;
  readonly evaluatedAt: number;
}

export function evaluationSuiteKey(result: EvaluationResult): string {
  return `${result.suiteId}:v${result.suiteVersion}`;
}

export function evaluationSuiteLabel(
  key: string,
  results: readonly EvaluationResult[],
): string {
  const result = results.find((item) => evaluationSuiteKey(item) === key);

  return result
    ? `${result.suiteSnapshot?.name ?? result.suiteId} · v${result.suiteVersion}`
    : key;
}

export function getHistoryPageItems(
  current: number,
  total: number,
): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  const pages = new Set([1, total, current, current - 1, current + 1, 2, total - 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const items: (number | 'ellipsis')[] = [];

  for (const page of sorted) {
    const previous = items.at(-1);

    if (typeof previous === 'number' && page - previous > 1) {
      items.push('ellipsis');
    }

    items.push(page);
  }

  return items;
}
