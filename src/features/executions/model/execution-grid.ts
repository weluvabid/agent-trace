import { getActiveExecutionDuration } from '@/domain/execution-duration';
import type { SimulationRecord } from '@/runtime/contracts';

export interface ExecutionGridRow {
  readonly id: string;
  readonly record: SimulationRecord;
  readonly status: string;
  readonly durationMs: number | null;
  readonly toolCount: number;
  readonly eventCount: number;
  readonly startedAt: number;
  readonly outcome: string;
}

function durationMs(record: SimulationRecord): number | null {
  if (!record.execution.completedAt) return null;

  return (
    getActiveExecutionDuration(
      record.execution.startedAt,
      record.execution.completedAt,
      record.events,
    ) ?? null
  );
}

function outcomeLabel(record: SimulationRecord): string {
  if (record.execution.status === 'cancelled') {
    const cancellation = [...record.events]
      .reverse()
      .find(
        (event) =>
          event.type === 'error' &&
          typeof event.payload === 'object' &&
          event.payload !== null &&
          'code' in event.payload &&
          event.payload.code === 'SIMULATION_CANCELLED',
      );
    const payload = cancellation?.payload;

    if (
      typeof payload === 'object' &&
      payload !== null &&
      'message' in payload &&
      typeof payload.message === 'string' &&
      /refreshed or closed|page (?:was )?unload/i.test(payload.message)
    ) {
      return 'Cancelled by page refresh or close';
    }

    if (
      typeof payload === 'object' &&
      payload !== null &&
      'source' in payload &&
      payload.source === 'workspace_stop'
    ) {
      return 'Cancelled by user';
    }

    return 'Cancelled';
  }

  if (record.execution.status === 'waiting_approval') return 'Approval required';

  if (record.execution.status === 'failed') return 'Execution failed';

  const approvalResolution = [...record.events]
    .reverse()
    .find((event) => event.type === 'approval_resolved');

  if (
    approvalResolution &&
    typeof approvalResolution.payload === 'object' &&
    approvalResolution.payload !== null &&
    'approved' in approvalResolution.payload &&
    approvalResolution.payload.approved === false
  ) {
    return 'Approval rejected';
  }

  if (record.events.some((event) => event.type === 'error')) return 'Recovered after tool error';

  if (record.events.some((event) => event.type === 'output')) return 'Output produced';

  return 'No output';
}

export function buildExecutionGridRows(records: readonly SimulationRecord[]): ExecutionGridRow[] {
  return records.map((record) => ({
    id: record.execution.id,
    record,
    status: record.execution.status,
    durationMs: durationMs(record),
    toolCount: record.events.filter((event) => event.type === 'tool_call').length,
    eventCount: record.events.length,
    startedAt: Date.parse(record.execution.startedAt),
    outcome: outcomeLabel(record),
  }));
}

export function getExecutionStatusVariant(
  status: string,
): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'completed') return 'default';

  if (status === 'failed') return 'destructive';

  if (status === 'waiting_approval') return 'outline';

  return 'secondary';
}

export function getExecutionGridPageItems(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

  const pages = new Set([1, total, current, current - 1, current + 1, 2, total - 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const items: (number | 'ellipsis')[] = [];

  for (const page of sorted) {
    const previous = items.at(-1);

    if (typeof previous === 'number' && page - previous > 1) items.push('ellipsis');

    items.push(page);
  }

  return items;
}
