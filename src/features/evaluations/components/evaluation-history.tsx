'use client';

import { useMemo, useState } from 'react';
import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type SortingState,
} from '@tanstack/react-table';
import { Search, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import type { EvaluationResult } from '@/domain/model';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox';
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  EVALUATION_STATUSES,
  evaluationSuiteKey,
  evaluationSuiteLabel,
  formatEvaluationTimestamp,
  getHistoryPageItems,
  type EvaluationHistoryRow,
} from '@/features/evaluations/model';

interface EvaluationHistoryProps {
  readonly results: readonly EvaluationResult[];
  readonly onInspect: (result: EvaluationResult) => void;
}

export function EvaluationHistory({ results, onInspect }: EvaluationHistoryProps) {
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatuses, setHistoryStatuses] = useState<string[]>([]);
  const [historySuites, setHistorySuites] = useState<string[]>([]);
  const historySuiteAnchor = useComboboxAnchor();
  const [paginationState, setPaginationState] = useState<{
    readonly pagination: PaginationState;
    readonly resultCount: number;
  }>({
    pagination: { pageIndex: 0, pageSize: 10 },
    resultCount: results.length,
  });
  const historyPagination =
    paginationState.resultCount === results.length
      ? paginationState.pagination
      : { ...paginationState.pagination, pageIndex: 0 };
  const [historySorting, setHistorySorting] = useState<SortingState>([
    { id: 'evaluatedAt', desc: true },
  ]);

  const setHistoryPagination = (
    updater: PaginationState | ((current: PaginationState) => PaginationState),
  ): void => {
    setPaginationState((current) => {
      const currentPagination =
        current.resultCount === results.length
          ? current.pagination
          : { ...current.pagination, pageIndex: 0 };

      return {
        pagination: typeof updater === 'function' ? updater(currentPagination) : updater,
        resultCount: results.length,
      };
    });
  };

  const historySuiteOptions = useMemo(
    () => [...new Set(results.map(evaluationSuiteKey))].sort(),
    [results],
  );
  const filteredResults = useMemo(() => {
    const query = historySearch.trim().toLocaleLowerCase();

    return results.filter((result) => {
      const suiteKeyForResult = evaluationSuiteKey(result);
      const status = result.passed ? 'passed' : 'failed';
      const searchable = [
        result.executionId,
        result.suiteId,
        result.suiteSnapshot?.name ?? '',
        result.agentVersionId ?? '',
        result.evaluatorVersion ?? '',
      ]
        .join(' ')
        .toLocaleLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (historyStatuses.length === 0 || historyStatuses.includes(status)) &&
        (historySuites.length === 0 || historySuites.includes(suiteKeyForResult))
      );
    });
  }, [historySearch, historyStatuses, historySuites, results]);
  const historyRows = useMemo<EvaluationHistoryRow[]>(
    () =>
      filteredResults.map((result) => ({
        id: result.id,
        result,
        status: result.passed ? 'passed' : 'failed',
        executionId: result.executionId,
        suite: result.suiteSnapshot?.name ?? result.suiteId,
        suiteVersion: result.suiteVersion,
        assertionScore: `${result.assertions.filter((item) => item.passed).length}/${result.assertions.length}`,
        agentVersion: result.agentVersionId ?? 'Unknown',
        evaluatedAt: Date.parse(result.evaluatedAt),
      })),
    [filteredResults],
  );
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
        cell: ({ row }) => (
          <Link
            href={`/executions/${encodeURIComponent(row.original.executionId)}`}
            className="inline-flex max-w-full items-center gap-2 font-mono text-xs hover:underline"
            aria-label={`Open execution ${row.original.executionId}`}
          >
            <span className="truncate">{row.original.executionId}</span>
            <ExternalLink className="size-3 shrink-0" />
          </Link>
        ),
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
      <CardHeader>
        <CardTitle className="text-base">Evaluation history</CardTitle>
        <p className="text-xs text-muted-foreground">
          Immutable result snapshots persisted in this browser. Each row represents a distinct
          evaluation run.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-col gap-2">
          <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative w-full min-w-0 sm:flex-1 sm:basis-64">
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
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <Select
                  value={historyStatuses[0] ?? 'all'}
                  onValueChange={(value) => {
                    setHistoryStatuses(value === 'all' ? [] : [value]);
                    setHistoryPagination((current) => ({ ...current, pageIndex: 0 }));
                  }}
                >
                  <SelectTrigger
                    className="w-full sm:w-40"
                    aria-label="Filter evaluations by result"
                  >
                    <SelectValue placeholder="All results" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All results</SelectItem>
                    {EVALUATION_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        {status === 'passed' ? 'Passed' : 'Failed'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Combobox
                  multiple
                  autoHighlight
                  items={historySuiteOptions}
                  value={historySuites}
                  onValueChange={(values) => {
                    setHistorySuites(values);
                    setHistoryPagination((current) => ({ ...current, pageIndex: 0 }));
                  }}
                >
                  <ComboboxChips
                    ref={historySuiteAnchor}
                    className="min-h-9 w-full flex-nowrap sm:min-w-64 sm:flex-1"
                    aria-label="Filter evaluations by suite"
                  >
                    <ComboboxValue>
                      {(values) => (
                        <>
                          {values.length > 0 && (
                            <ComboboxChip key={values[0]} className="max-w-[13rem] truncate">
                              {evaluationSuiteLabel(values[0], results)}
                            </ComboboxChip>
                          )}
                          {values.length > 1 && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="shrink-0 cursor-help rounded-md px-1.5 py-1 text-xs text-muted-foreground underline decoration-dotted underline-offset-4">
                                  +{values.length - 1} more
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="bottom" align="start" className="max-w-80">
                                <div className="space-y-1">
                                  {values.map((value: string) => (
                                    <p key={value}>{evaluationSuiteLabel(value, results)}</p>
                                  ))}
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          )}
                          <ComboboxChipsInput
                            className="min-w-16 flex-1"
                            placeholder={values.length ? 'Add suite…' : 'Filter suites…'}
                          />
                        </>
                      )}
                    </ComboboxValue>
                  </ComboboxChips>
                  <ComboboxContent anchor={historySuiteAnchor}>
                    <ComboboxEmpty>No matching suites.</ComboboxEmpty>
                    <ComboboxList>
                      {(value) => (
                        <ComboboxItem key={value} value={value}>
                          {evaluationSuiteLabel(value, results)}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </div>
            </div>
            <div className="flex justify-end">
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
          <p className="text-right text-xs text-muted-foreground">
            {filteredResults.length.toLocaleString()} matching evaluations
          </p>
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
