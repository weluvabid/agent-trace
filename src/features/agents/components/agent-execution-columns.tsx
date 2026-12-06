import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import { getActiveExecutionDuration } from '@/domain/execution-duration';
import type { ExecutionStatus } from '@/domain/model';
import type { SimulationRecord } from '@/runtime/contracts';
import { Badge } from '@/components/ui/badge';
import { CopyButton } from '@/components/copy-button';
import { DataGridColumnHeader } from '@/components/reui/data-grid/data-grid-column-header';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid';

function getStatusVariant(
  status: ExecutionStatus,
): 'default' | 'secondary' | 'destructive' | 'outline' {
  switch (status) {
    case 'completed':
      return 'default';
    case 'failed':
      return 'destructive';
    case 'running':
    case 'queued':
    case 'waiting_approval':
      return 'secondary';
    case 'cancelled':
      return 'outline';
  }
}

function compactId(value: string, start = 12, end = 8): string {
  if (value.length <= start + end + 1) return value;

  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

function formatDuration(record: SimulationRecord): string {
  const { startedAt, completedAt } = record.execution;

  if (!completedAt) return 'In progress';

  const duration = getActiveExecutionDuration(startedAt, completedAt, record.events) ?? 0;

  return duration < 1_000 ? `${duration} ms` : `${(duration / 1_000).toFixed(2)} s`;
}

function countToolCalls(record: SimulationRecord): number {
  return record.events.filter((event) => event.type === 'tool_call').length;
}

export function createAgentExecutionColumns(): ColumnDef<DataGridFeatures, SimulationRecord>[] {
  return [
    {
      accessorFn: (record) => record.execution.id,
      id: 'execution',
      header: ({ column }) => <DataGridColumnHeader title="Execution" column={column} />,
      cell: ({ row }) => {
        const execution = row.original.execution;
        const isGroq = execution.provider === 'groq';
        const runtimeLabel = isGroq
          ? 'Groq'
          : execution.provider === 'local_simulation' || execution.isSimulated
            ? 'Local'
            : 'External';

        return (
          <div className="min-w-0 space-y-1">
            <div className="flex min-w-0 items-center gap-1">
              <Link
                href={`/executions/${encodeURIComponent(execution.id)}`}
                className="truncate font-mono text-xs font-medium hover:underline"
                title={execution.id}
              >
                {compactId(execution.id)}
              </Link>
              <CopyButton value={execution.id} label="Execution ID" />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <Badge variant={isGroq ? 'default' : 'secondary'}>{runtimeLabel}</Badge>
              {isGroq && execution.model ? (
                <span className="truncate text-xs text-muted-foreground" title={execution.model}>
                  {execution.model}
                </span>
              ) : null}
            </div>
          </div>
        );
      },
      size: 240,
    },
    {
      accessorFn: (record) => record.execution.status,
      id: 'status',
      header: ({ column }) => <DataGridColumnHeader title="Status" column={column} />,
      cell: ({ row }) => (
        <Badge variant={getStatusVariant(row.original.execution.status)}>
          {row.original.execution.status.replaceAll('_', ' ')}
        </Badge>
      ),
      size: 150,
    },
    {
      accessorFn: formatDuration,
      id: 'duration',
      header: ({ column }) => <DataGridColumnHeader title="Duration" column={column} />,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs tabular-nums">
          {formatDuration(row.original)}
        </span>
      ),
      size: 120,
    },
    {
      accessorFn: countToolCalls,
      id: 'toolCalls',
      header: ({ column }) => <DataGridColumnHeader title="Tool calls" column={column} />,
      cell: ({ row }) => (
        <span className="text-xs tabular-nums">{countToolCalls(row.original)}</span>
      ),
      size: 105,
    },
    {
      accessorFn: (record) => record.execution.startedAt,
      id: 'startedAt',
      header: ({ column }) => <DataGridColumnHeader title="Started" column={column} />,
      cell: ({ row }) => (
        <time
          className="whitespace-nowrap text-xs text-muted-foreground"
          dateTime={row.original.execution.startedAt}
        >
          {new Date(row.original.execution.startedAt).toLocaleString()}
        </time>
      ),
      size: 190,
    },
  ];
}
