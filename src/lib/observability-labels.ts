import type { TraceEventType } from '@/domain/model';
import type { ToolName } from '@/runtime/tools';

export const EVENT_PRESENTATION: Record<
  TraceEventType,
  { readonly label: string; readonly description: string }
> = {
  input: { label: 'Agent input received', description: 'The task or input supplied to the agent.' },
  planning: {
    label: 'Execution plan created',
    description: 'The agent selected an execution strategy before acting.',
  },
  context_retrieval: {
    label: 'Context retrieved',
    description: 'The agent gathered supporting information for the task.',
  },
  tool_call: {
    label: 'Tool called',
    description: 'The agent requested an operation from a tool.',
  },
  tool_result: {
    label: 'Tool result received',
    description: 'A tool returned information to the agent.',
  },
  reasoning_summary: {
    label: 'Execution summary recorded',
    description: 'A structured summary of execution decisions or progress.',
  },
  approval_requested: {
    label: 'Human approval requested',
    description: 'The agent paused and requested human review before continuing.',
  },
  approval_resolved: {
    label: 'Human decision recorded',
    description: 'A human approval or rejection was recorded.',
  },
  output: { label: 'Final output produced', description: 'The agent produced its final response.' },
  error: { label: 'Execution error recorded', description: 'An error occurred during execution.' },
};

export const TOOL_PRESENTATION: Record<
  ToolName,
  { readonly label: string; readonly description: string }
> = {
  search_knowledge_base: {
    label: 'Knowledge-base search',
    description: 'Searches indexed reference material for relevant information.',
  },
  fetch_document: {
    label: 'Document retrieval',
    description: 'Retrieves the contents of a selected document.',
  },
  calculate_metric: {
    label: 'Metric calculation',
    description: 'Calculates a supported business or execution metric.',
  },
};

const ASSERTION_LABELS: Record<string, string> = {
  required_tool: 'Required tool',
  forbidden_tool: 'Forbidden tool',
  required_event: 'Required event',
  max_duration: 'Maximum duration',
  output_contains: 'Output contains',
};

export function formatTraceEventType(type: TraceEventType): string {
  return EVENT_PRESENTATION[type]?.label ?? type.replaceAll('_', ' ');
}

export function formatToolName(name: string): string {
  return TOOL_PRESENTATION[name as ToolName]?.label ?? name;
}

export function describeToolName(name: string): string | undefined {
  return TOOL_PRESENTATION[name as ToolName]?.description;
}

export function formatAssertionType(type: string): string {
  return ASSERTION_LABELS[type] ?? type.replaceAll('_', ' ');
}

export function parseToolEvidence(value: string): readonly string[] {
  const names = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const uniqueNames = [...new Set(names)];

  return uniqueNames.length > 0 &&
    uniqueNames.every((name) => Object.hasOwn(TOOL_PRESENTATION, name))
    ? uniqueNames
    : [];
}

export function formatExecutionStatus(status: string): string {
  const labels: Record<string, string> = {
    queued: 'Queued',
    running: 'Running',
    waiting_approval: 'Waiting for human approval',
    completed: 'Completed',
    failed: 'Failed',
    cancelled: 'Cancelled',
  };

  return labels[status] ?? status.replaceAll('_', ' ');
}

export function formatDecision(value: string): string {
  const labels: Record<string, string> = {
    sufficient_evidence: 'Sufficient evidence gathered',
    approved: 'Approved',
    rejected: 'Rejected',
  };

  return labels[value] ?? value.replaceAll('_', ' ');
}

export function formatRequestedAction(value: string): string {
  const labels: Record<string, string> = {
    apply_recommended_action: 'Apply recommended action',
    issue_credit: 'Issue credit',
  };

  return labels[value] ?? value.replaceAll('_', ' ');
}

export function formatTraceIssue(code: string): string {
  const labels: Record<string, string> = {
    duplicate_sequence: 'Duplicate event sequence',
    duplicate_event_id: 'Duplicate event ID',
    invalid_sequence: 'Invalid event sequence',
    missing_parent: 'Missing parent event',
    invalid_timestamp: 'Invalid timestamp',
    invalid_duration: 'Invalid duration',
  };

  return labels[code] ?? code.replaceAll('_', ' ');
}
