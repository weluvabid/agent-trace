import { formatExecutionStatus } from '@/lib/observability-labels';
import type { SimulationRecord } from '@/runtime/contracts';

export function shortExecutionId(id: string): string {
  return id.length > 22 ? `${id.slice(0, 12)}…${id.slice(-6)}` : id;
}

export function formatExecutionDate(value: string): string {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? 'Unknown time'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatDuration(value: number): string {
  return value < 1_000 ? `${value.toFixed(0)} ms` : `${(value / 1_000).toFixed(2)} s`;
}

export function getExecutionOptionLabel(record: SimulationRecord | undefined): string {
  if (!record) return 'Select an execution';

  return `${shortExecutionId(record.execution.id)} · ${formatExecutionStatus(record.execution.status)} · ${formatExecutionDate(record.execution.startedAt)}`;
}
