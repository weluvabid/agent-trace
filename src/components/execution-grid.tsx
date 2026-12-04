'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type SortingState,
} from '@tanstack/react-table';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { EXECUTION_STATUSES, type ExecutionStatus } from '@/domain/model';
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from '@/components/reui/data-grid/data-grid';
import { DataGridColumnHeader } from '@/components/reui/data-grid/data-grid-column-header';
import { DataGridTable } from '@/components/reui/data-grid/data-grid-table';
import type { SimulationRecord } from '@/runtime/contracts';
import { searchExecution } from './execution-filters';

interface ExecutionGridRow {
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

  const duration =
    Date.parse(record.execution.completedAt) - Date.parse(record.execution.startedAt);

  return Number.isFinite(duration) && duration >= 0 ? duration : null;
}

function outcomeLabel(record: SimulationRecord): string {
  if (record.execution.status === 'waiting_approval') return 'Approval required';

  if (record.execution.status === 'failed') return 'Execution failed';

  if (record.events.some((event) => event.type === 'error')) return 'Recovered after tool error';

  if (record.events.some((event) => event.type === 'output')) return 'Output produced';

  return 'No output';
}

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'completed') return 'default';

  if (status === 'failed') return 'destructive';

  if (status === 'waiting_approval') return 'outline';

  return 'secondary';
}

function pageItems(current: number, total: number): (number | 'ellipsis')[] {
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

export function ExecutionGrid({ records }: { readonly records: readonly SimulationRecord[] }) {
  const [search, setSearch] = useState('');
  const [selectedStatuses, setSelectedStatuses] = useState<ExecutionStatus[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState<SortingState>([{ id: 'startedAt', desc: true }]);

  const filteredRecords = useMemo(
    () =>
      records.filter(
        (record) =>
          searchExecution(record, search) &&
          (selectedStatuses.length === 0 || selectedStatuses.includes(record.execution.status)),
      ),
    [records, search, selectedStatuses],
  );

  const rows = useMemo<ExecutionGridRow[]>(
    () =>
      filteredRecords.map((record) => ({
        id: record.execution.id,
        record,
        status: record.execution.status,
        durationMs: durationMs(record),
        toolCount: record.events.filter((event) => event.type === 'tool_call').length,
        eventCount: record.events.length,
        startedAt: Date.parse(record.execution.startedAt),
        outcome: outcomeLabel(record),
      })),
    [filteredRecords],
  );

  const columns = useMemo<ColumnDef<DataGridFeatures, ExecutionGridRow>[]>(
    () => [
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
              {row.original.record.execution.isSimulated ? 'Local simulation' : 'Live execution'}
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
          <Badge variant={statusVariant(row.original.status)}>
            {row.original.status.replaceAll('_', ' ')}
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
    ],
    [],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / pagination.pageSize));
  const safePageIndex = Math.min(pagination.pageIndex, pageCount - 1);
  const safePagination =
    safePageIndex === pagination.pageIndex
      ? pagination
      : { ...pagination, pageIndex: safePageIndex };

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: rows,
    getRowId: (row: ExecutionGridRow) => row.id,
    pageCount,
    state: {
      pagination: safePagination,
      sorting,
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
  });

  const firstRow = rows.length === 0 ? 0 : safePageIndex * pagination.pageSize + 1;
  const lastRow = Math.min((safePageIndex + 1) * pagination.pageSize, rows.length);
  const pages = pageItems(safePageIndex + 1, pageCount);

  const changePage = (page: number): void => {
    setPagination((current) => ({ ...current, pageIndex: page - 1 }));
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start">
          <div className="relative w-full min-w-0 max-w-md">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              className="pl-9"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
              placeholder="Search ID, tool, event, payload..."
              aria-label="Search executions"
            />
            {search ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1 size-7"
                onClick={() => {
                  setSearch('');
                  setPagination((current) => ({ ...current, pageIndex: 0 }));
                }}
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </div>
          <div className="w-full sm:max-w-sm">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className="h-auto min-h-10 w-full justify-between gap-2 px-3 py-2 sm:max-w-sm"
                  aria-label="Filter executions by status"
                >
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                    {selectedStatuses.length ? (
                      selectedStatuses.map((status) => (
                        <Badge key={status} variant="secondary" className="gap-1">
                          {status.replaceAll('_', ' ')}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-muted-foreground">All statuses</span>
                    )}
                    <span className="px-1 text-muted-foreground">Add status…</span>
                  </span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-[var(--radix-popover-trigger-width)] min-w-56 p-0"
              >
                <Command>
                  <CommandInput placeholder="Search statuses…" />
                  <CommandList>
                    <CommandEmpty>No matching statuses.</CommandEmpty>
                    <CommandGroup>
                      {EXECUTION_STATUSES.map((status) => {
                        const selected = selectedStatuses.includes(status);

                        return (
                          <CommandItem
                            key={status}
                            value={status}
                            onSelect={() => {
                              setSelectedStatuses((current) =>
                                selected
                                  ? current.filter((item) => item !== status)
                                  : [...current, status],
                              );
                              setPagination((current) => ({ ...current, pageIndex: 0 }));
                            }}
                          >
                            <Check
                              className={
                                selected ? 'mr-2 size-4 opacity-100' : 'mr-2 size-4 opacity-0'
                              }
                            />
                            {status.replaceAll('_', ' ')}
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            {selectedStatuses.length > 0 ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="mt-1 h-auto px-0 text-xs text-muted-foreground"
                onClick={() => {
                  setSelectedStatuses([]);
                  setPagination((current) => ({ ...current, pageIndex: 0 }));
                }}
              >
                Clear status filters
              </Button>
            ) : null}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 xl:justify-end">
          <p className="text-xs text-muted-foreground">
            {filteredRecords.length.toLocaleString()} matching executions
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setSearch('');
              setSelectedStatuses([]);
              setPagination((current) => ({ ...current, pageIndex: 0 }));
              setSorting([{ id: 'startedAt', desc: true }]);
            }}
          >
            Reset view
          </Button>
        </div>
      </div>

      <DataGrid
        table={table}
        recordCount={rows.length}
        tableLayout={{
          dense: true,
          rowBorder: true,
          headerBackground: false,
          width: 'auto',
        }}
        emptyMessage={
          records.length === 0
            ? 'No executions yet. Run a simulation to create your first execution.'
            : 'No executions match the current search and filters.'
        }
      >
        <DataGridContainer className="overflow-hidden rounded-lg border">
          <ScrollArea className="w-full">
            <DataGridTable />
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        </DataGridContainer>
      </DataGrid>

      <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>
            Showing{' '}
            <span className="font-medium text-foreground">
              {firstRow}–{lastRow}
            </span>{' '}
            of <span className="font-medium text-foreground">{rows.length.toLocaleString()}</span>
          </span>
          <div className="flex items-center gap-2">
            <span>Rows per page</span>
            <Select
              value={String(pagination.pageSize)}
              onValueChange={(value) => setPagination({ pageIndex: 0, pageSize: Number(value) })}
            >
              <SelectTrigger size="sm" className="w-20">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 25, 50].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {pageCount > 1 ? (
          <Pagination>
            <PaginationContent>
              {safePageIndex > 0 ? (
                <PaginationItem>
                  <PaginationPrevious
                    href="#"
                    onClick={(event) => {
                      event.preventDefault();
                      changePage(safePageIndex);
                    }}
                  />
                </PaginationItem>
              ) : null}
              {pages.map((page, index) =>
                page === 'ellipsis' ? (
                  <PaginationItem key={`ellipsis-${index}`}>
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : (
                  <PaginationItem key={page}>
                    <PaginationLink
                      href="#"
                      isActive={page === safePageIndex + 1}
                      onClick={(event) => {
                        event.preventDefault();
                        changePage(page);
                      }}
                    >
                      {page}
                    </PaginationLink>
                  </PaginationItem>
                ),
              )}
              {safePageIndex < pageCount - 1 ? (
                <PaginationItem>
                  <PaginationNext
                    href="#"
                    onClick={(event) => {
                      event.preventDefault();
                      changePage(safePageIndex + 2);
                    }}
                  />
                </PaginationItem>
              ) : null}
            </PaginationContent>
          </Pagination>
        ) : null}
      </div>
    </section>
  );
}
