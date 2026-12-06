'use client';

import { useMemo } from 'react';
import { useTable, type ColumnDef } from '@tanstack/react-table';
import { Search } from 'lucide-react';
import Link from 'next/link';
import type { EvaluationResult } from '@/domain/model';
import { Badge } from '@/components/ui/badge';
import { CopyButton } from '@/components/copy-button';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MultiSelect } from '@/components/ui/multi-select';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from '@/components/reui/data-grid/data-grid';
import { DataGridColumnHeader } from '@/components/reui/data-grid/data-grid-column-header';
import { DataGridTable } from '@/components/reui/data-grid/data-grid-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  EVALUATION_STATUSES,
  evaluationSuiteLabel,
  formatEvaluationTimestamp,
  getHistoryPageItems,
  type EvaluationHistoryRow,
} from '@/features/evaluations/model';
import { useEvaluationHistory } from '@/features/evaluations/hooks/use-evaluation-history';

function compactId(value: string, start = 12, end = 8): string {
  if (value.length <= start + end + 1) return value;

  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

interface EvaluationHistoryProps {
  readonly results: readonly EvaluationResult[];
  readonly onInspect: (result: EvaluationResult) => void;
}

export function EvaluationHistory({ results, onInspect }: EvaluationHistoryProps) {
  const {
    historySearch,
    setHistorySearch,
    historyStatuses,
    setHistoryStatuses,
    historySuites,
    setHistorySuites,
    historyPagination,
    setHistoryPagination,
    historySorting,
    setHistorySorting,
    historySuiteOptions,
    historyRows,
  } = useEvaluationHistory(results);
  const historyColumns = useMemo<ColumnDef<DataGridFeatures, EvaluationHistoryRow>[]>(
    () => [
      {
        accessorKey: 'status',
        header: ({ column }) => <DataGridColumnHeader title="Result" column={column} />,
        cell: ({ row }) => (
          <Badge variant={row.original.result.passed ? 'default' : 'destructive'}>
            {row.original.status}
          </Badge>
        ),
        size: 100,
      },
      {
        accessorKey: 'executionId',
        header: ({ column }) => <DataGridColumnHeader title="Execution" column={column} />,
        cell: ({ row }) => {
          const { executionId, result } = row.original;
          const isGroq = result.provider === 'groq';
          const runtimeLabel =
            result.provider === 'groq'
              ? 'Groq'
              : result.provider === 'local_simulation'
                ? 'Local'
                : null;

          return (
            <div className="min-w-0 space-y-1">
              <div className="flex min-w-0 items-center gap-1">
                <Link
                  href={`/executions/${encodeURIComponent(executionId)}`}
                  className="truncate font-mono text-xs hover:underline"
                  aria-label={`Open execution ${executionId}`}
                  title={executionId}
                >
                  {compactId(executionId)}
                </Link>
                <CopyButton value={executionId} label="Execution ID" />
              </div>
              {runtimeLabel ? (
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Badge variant={isGroq ? 'default' : 'secondary'}>{runtimeLabel}</Badge>
                  {isGroq && result.model ? (
                    <span className="truncate text-xs text-muted-foreground" title={result.model}>
                      {result.model}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        },
        size: 220,
      },
      {
        accessorKey: 'suite',
        header: ({ column }) => <DataGridColumnHeader title="Suite" column={column} />,
        cell: ({ row }) => <span className="text-xs">{row.original.suite}</span>,
        size: 180,
      },
      {
        accessorKey: 'suiteVersion',
        header: ({ column }) => <DataGridColumnHeader title="Version" column={column} />,
        cell: ({ row }) => <span className="font-mono text-xs">v{row.original.suiteVersion}</span>,
        size: 90,
      },
      {
        accessorKey: 'assertionScore',
        header: ({ column }) => <DataGridColumnHeader title="Assertions" column={column} />,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.assertionScore}</span>
        ),
        size: 100,
      },
      {
        accessorKey: 'agentVersion',
        header: ({ column }) => <DataGridColumnHeader title="Agent version" column={column} />,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.agentVersion}</span>,
        size: 170,
      },
      {
        accessorKey: 'evaluatedAt',
        header: ({ column }) => <DataGridColumnHeader title="Evaluated at" column={column} />,
        cell: ({ row }) => (
          <time
            className="whitespace-nowrap text-xs text-muted-foreground"
            dateTime={row.original.result.evaluatedAt}
          >
            {formatEvaluationTimestamp(row.original.result.evaluatedAt)}
          </time>
        ),
        size: 175,
      },
      {
        id: 'actions',
        header: ' ',
        cell: ({ row }) => (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              onInspect(row.original.result);
            }}
          >
            Inspect
          </Button>
        ),
        size: 90,
        enableSorting: false,
      },
    ],
    [onInspect],
  );
  const historyPageCount = Math.max(1, Math.ceil(historyRows.length / historyPagination.pageSize));
  const safeHistoryPageIndex = Math.min(historyPagination.pageIndex, historyPageCount - 1);
  const safeHistoryPagination =
    safeHistoryPageIndex === historyPagination.pageIndex
      ? historyPagination
      : { ...historyPagination, pageIndex: safeHistoryPageIndex };
  const historyTable = useTable({
    features: dataGridFeatures,
    columns: historyColumns,
    data: historyRows,
    getRowId: (row: EvaluationHistoryRow) => row.id,
    pageCount: historyPageCount,
    state: { pagination: safeHistoryPagination, sorting: historySorting },
    onPaginationChange: setHistoryPagination,
    onSortingChange: setHistorySorting,
  });
  const historyFirstRow =
    historyRows.length === 0 ? 0 : safeHistoryPageIndex * historyPagination.pageSize + 1;
  const historyLastRow = Math.min(
    (safeHistoryPageIndex + 1) * historyPagination.pageSize,
    historyRows.length,
  );
  const historyPages = getHistoryPageItems(safeHistoryPageIndex + 1, historyPageCount);
  const changeHistoryPage = (page: number): void => {
    setHistoryPagination((current) => ({ ...current, pageIndex: page - 1 }));
  };

  return (
    <Card>
      <CardHeader className="flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-base">Evaluation history</CardTitle>
          <p className="text-xs text-muted-foreground">
            Immutable result snapshots persisted in this browser. Each row represents a distinct
            evaluation run.
          </p>
        </div>
        <p className="mt-1 text-xs text-muted-foreground sm:mt-0 sm:shrink-0">
          {results.length.toLocaleString()} total evaluations
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <div className="grid min-w-0 gap-2 xl:grid-cols-[minmax(16rem,0.85fr)_minmax(13rem,0.7fr)_minmax(16rem,1fr)_auto] items-center">
            <div className="relative min-w-0">
              <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="pl-9"
                value={historySearch}
                onChange={(event) => {
                  setHistorySearch(event.target.value);
                  setHistoryPagination((current) => ({ ...current, pageIndex: 0 }));
                }}
                placeholder="Search execution, suite, agent version..."
                aria-label="Search evaluations"
              />
            </div>
            <MultiSelect
              value={historyStatuses}
              onValueChange={(values) => {
                setHistoryStatuses(values);
                setHistoryPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
              options={EVALUATION_STATUSES.map((status) => ({
                value: status,
                label: status === 'passed' ? 'Passed' : 'Failed',
              }))}
              placeholder="All results"
              ariaLabel="Filter evaluations by result"
              singleLine
              maxCount={1}
            />
            <MultiSelect
              value={historySuites}
              onValueChange={(values) => {
                setHistorySuites(values);
                setHistoryPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
              options={historySuiteOptions.map((value) => ({
                value,
                label: evaluationSuiteLabel(value, results),
              }))}
              placeholder="All suites"
              ariaLabel="Filter evaluations by suite"
              singleLine
              maxCount={1}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setHistorySearch('');
                setHistoryStatuses([]);
                setHistorySuites([]);
                setHistoryPagination((current) => ({ ...current, pageIndex: 0 }));
                setHistorySorting([{ id: 'evaluatedAt', desc: true }]);
              }}
            >
              Reset view
            </Button>
          </div>
        </div>
        <DataGrid
          table={historyTable}
          recordCount={historyRows.length}
          tableLayout={{ dense: true, rowBorder: true, headerBackground: false, width: 'auto' }}
          emptyMessage={
            results.length === 0
              ? 'No evaluations yet. Run a suite against a persisted execution.'
              : 'No evaluations match the current search and filters.'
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
                {historyFirstRow}–{historyLastRow}
              </span>{' '}
              of{' '}
              <span className="font-medium text-foreground">
                {historyRows.length.toLocaleString()}
              </span>
            </span>
            <div className="flex items-center gap-2">
              <span>Rows per page</span>
              <Select
                value={String(historyPagination.pageSize)}
                onValueChange={(value) =>
                  setHistoryPagination({ pageIndex: 0, pageSize: Number(value) })
                }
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
          {historyPageCount > 1 ? (
            <Pagination>
              <PaginationContent>
                {safeHistoryPageIndex > 0 ? (
                  <PaginationItem>
                    <PaginationPrevious
                      href="#"
                      onClick={(event) => {
                        event.preventDefault();
                        changeHistoryPage(safeHistoryPageIndex);
                      }}
                    />
                  </PaginationItem>
                ) : null}
                {historyPages.map((page, index) =>
                  page === 'ellipsis' ? (
                    <PaginationItem key={`history-ellipsis-${index}`}>
                      <PaginationEllipsis />
                    </PaginationItem>
                  ) : (
                    <PaginationItem key={page}>
                      <PaginationLink
                        href="#"
                        isActive={page === safeHistoryPageIndex + 1}
                        onClick={(event) => {
                          event.preventDefault();
                          changeHistoryPage(page);
                        }}
                      >
                        {page}
                      </PaginationLink>
                    </PaginationItem>
                  ),
                )}
                {safeHistoryPageIndex < historyPageCount - 1 ? (
                  <PaginationItem>
                    <PaginationNext
                      href="#"
                      onClick={(event) => {
                        event.preventDefault();
                        changeHistoryPage(safeHistoryPageIndex + 2);
                      }}
                    />
                  </PaginationItem>
                ) : null}
              </PaginationContent>
            </Pagination>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
