import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import { Badge } from '@/components/ui/badge';
import { DataGridColumnHeader } from '@/components/reui/data-grid/data-grid-column-header';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid';
import { formatExecutionStatus } from '@/lib/observability-labels';
import {
  getExecutionStatusVariant,
  type ExecutionGridRow,
} from '@/features/executions/model/execution-grid';

export const EXECUTION_GRID_COLUMNS: ColumnDef<DataGridFeatures, ExecutionGridRow>[] = [
  {
    accessorKey: 'id',
    id: 'execution',
    header: ({ column }) => <DataGridColumnHeader title="Execution" column={column} />,
    cell: ({ row }) => (
      <div className="min-w-0 space-y-1">
        <Link
          className="font-mono text-xs font-medium text-foreground hover:underline"
          href={`/executions/${encodeURIComponent(row.original.id)}`}
        >
          {row.original.id}
        </Link>
        <p className="text-[11px] text-muted-foreground">
          {row.original.record.execution.provider === 'groq'
            ? `Groq · ${row.original.record.execution.model ?? 'Model pending'}`
            : row.original.record.execution.isSimulated
              ? 'Local simulation'
              : 'External execution'}
        </p>
      </div>
    ),
    size: 210,
    enableHiding: false,
  },
  {
    accessorKey: 'record.execution.agentVersionId',
    id: 'agentVersion',
    header: ({ column }) => <DataGridColumnHeader title="Agent version" column={column} />,
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">
        {row.original.record.execution.agentVersionId}
      </span>
    ),
    size: 160,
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
    size: 180,
  },
];
