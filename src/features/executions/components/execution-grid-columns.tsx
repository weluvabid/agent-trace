'use client';

import Link from 'next/link';
import { Copy } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataGridColumnHeader } from '@/components/reui/data-grid/data-grid-column-header';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid';
import { formatExecutionStatus } from '@/lib/observability-labels';
import {
  getExecutionStatusVariant,
  type ExecutionGridRow,
} from '@/features/executions/model/execution-grid';

function compactId(value: string, start = 12, end = 8): string {
  if (value.length <= start + end + 1) return value;

  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

function copyValue(value: string, label: string): void {
  navigator.clipboard.writeText(value).then(
    () => toast.success(`${label} copied`),
    () => toast.error(`Unable to copy ${label.toLowerCase()}`),
  );
}

export const EXECUTION_GRID_COLUMNS: ColumnDef<DataGridFeatures, ExecutionGridRow>[] = [
  {
    accessorKey: 'id',
    id: 'execution',
    header: ({ column }) => <DataGridColumnHeader title="Execution" column={column} />,
    cell: ({ row }) => {
      const execution = row.original.record.execution;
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
              className="truncate font-mono text-xs font-medium text-foreground hover:underline"
              href={`/executions/${encodeURIComponent(row.original.id)}`}
              title={row.original.id}
            >
              {compactId(row.original.id)}
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-6 shrink-0"
              aria-label="Copy execution ID"
              title="Copy execution ID"
              onClick={() => copyValue(row.original.id, 'Execution ID')}
            >
              <Copy className="size-3" />
            </Button>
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
    size: 230,
    enableHiding: false,
  },
  {
    accessorKey: 'record.execution.agentVersionId',
    id: 'agentVersion',
    header: ({ column }) => <DataGridColumnHeader title="Agent version" column={column} />,
    cell: ({ row }) => (
      <span
        className="font-mono text-xs text-muted-foreground"
        title={row.original.record.execution.agentVersionId}
      >
        {compactId(row.original.record.execution.agentVersionId, 12, 6)}
      </span>
    ),
    size: 145,
  },
  {
    accessorKey: 'status',
    header: ({ column }) => <DataGridColumnHeader title="Status" column={column} />,
    cell: ({ row }) => (
      <Badge variant={getExecutionStatusVariant(row.original.status)}>
        {formatExecutionStatus(row.original.status)}
      </Badge>
    ),
    size: 150,
  },
  {
    accessorKey: 'durationMs',
    header: ({ column }) => <DataGridColumnHeader title="Duration" column={column} />,
    cell: ({ row }) => {
      const value = row.original.durationMs;

      return (
        <span className="font-mono text-xs tabular-nums">
          {value === null
            ? 'In progress'
            : value < 1000
              ? `${value}ms`
              : `${(value / 1000).toFixed(2)}s`}
        </span>
      );
    },
    size: 115,
  },
  {
    accessorKey: 'toolCount',
    header: ({ column }) => <DataGridColumnHeader title="Tools" column={column} />,
    cell: ({ row }) => <span className="text-xs tabular-nums">{row.original.toolCount}</span>,
    size: 80,
  },
  {
    accessorKey: 'eventCount',
    header: ({ column }) => <DataGridColumnHeader title="Events" column={column} />,
    cell: ({ row }) => <span className="text-xs tabular-nums">{row.original.eventCount}</span>,
    size: 80,
  },
  {
    accessorKey: 'startedAt',
    header: ({ column }) => <DataGridColumnHeader title="Started" column={column} />,
    cell: ({ row }) => (
      <time
        className="whitespace-nowrap text-xs text-muted-foreground"
        dateTime={row.original.record.execution.startedAt}
        title={new Date(row.original.startedAt).toISOString()}
      >
        {new Date(row.original.startedAt).toLocaleString()}
      </time>
    ),
    size: 185,
  },
  {
    accessorKey: 'outcome',
    header: ({ column }) => <DataGridColumnHeader title="Outcome" column={column} />,
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground">{row.original.outcome}</span>
    ),
    size: 210,
  },
];
