'use client';

import { getActiveExecutionDuration } from '@/domain/execution-duration';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useTable, type PaginationState, type SortingState } from '@tanstack/react-table';
import { Bot, Cpu, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import type { AgentVersion, EvaluationResult, ExecutionStatus } from '@/domain/model';
import type { SimulationRecord } from '@/runtime/contracts';
import { listSimulationRecords } from '@/persistence/database';
import { listWorkspaceRecords } from '@/persistence/workspace';
import { WORKSPACE_DATA_CHANGED } from '@/persistence/workspace-events';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
} from '@/components/reui/data-grid/data-grid';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid';
import { DataGridTable } from '@/components/reui/data-grid/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { DataGridColumnHeader } from '@/components/reui/data-grid/data-grid-column-header';
import type { ColumnDef } from '@tanstack/react-table';

interface AgentRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

interface AgentVersionRecord extends AgentVersion {
  readonly promptVersion?: string;
  readonly instructionVersion?: string;
  readonly toolDefinitionVersion?: string;
}

const DEFAULT_AGENTS: readonly AgentRecord[] = [
  {
    id: 'agent_groq',
    name: 'Groq research agent',
    description: 'LLM-driven agent using Groq inference and local fixture-backed tools.',
  },
  {
    id: 'agent_local_simulation',
    name: 'Local simulation agent',
    description: 'Rule-based agent policy used by the deterministic browser simulator.',
  },
];

const PAGE_SIZES = [10, 25, 50] as const;

function belongsToAgent(record: SimulationRecord, agentId: string): boolean {
  if (agentId === 'agent_groq') {
    return (
      record.execution.provider === 'groq' ||
      record.execution.agentVersionId.startsWith('agent_groq_')
    );
  }

  return (
    record.execution.provider === 'local_simulation' ||
    record.execution.agentVersionId.startsWith('agent_local_simulation_v')
  );
}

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

function formatDuration(record: SimulationRecord): string {
  const { startedAt, completedAt } = record.execution;

  if (!completedAt) return 'In progress';

  const duration = getActiveExecutionDuration(startedAt, completedAt, record.events) ?? 0;

  return duration < 1_000 ? `${duration} ms` : `${(duration / 1_000).toFixed(2)} s`;
}

function countToolCalls(record: SimulationRecord): number {
  return record.events.filter((event) => event.type === 'tool_call').length;
}

function createAgentExecutionColumns(): ColumnDef<DataGridFeatures, SimulationRecord>[] {
  return [
    {
      accessorFn: (record) => record.execution.id,
      id: 'execution',
      header: ({ column }) => <DataGridColumnHeader title="Execution" column={column} />,
      cell: ({ row }) => (
        <div className="min-w-0 space-y-1">
          <Link
            href={`/executions/${encodeURIComponent(row.original.execution.id)}`}
            className="font-mono text-xs font-medium hover:underline"
          >
            {row.original.execution.id}
          </Link>
          {row.original.execution.model ? (
            <p className="text-xs text-muted-foreground">{row.original.execution.model}</p>
          ) : null}
        </div>
      ),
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

export default function AgentsPage() {
  const [agents, setAgents] = useState<readonly AgentRecord[]>([]);
  const [versions, setVersions] = useState<readonly AgentVersionRecord[]>([]);
  const [records, setRecords] = useState<readonly SimulationRecord[]>([]);
  const [evaluations, setEvaluations] = useState<readonly EvaluationResult[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [search, setSearch] = useState('');
  const [statuses, setStatuses] = useState<ExecutionStatus[]>([]);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(10);
  const [pageIndex, setPageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  useEffect(() => {
    let active = true;
    let request = 0;

    const refresh = async (): Promise<void> => {
      const currentRequest = ++request;
      const [agentRows, versionRows, executionRows, evaluationRows] = await Promise.all([
        listWorkspaceRecords<AgentRecord>('agents'),
        listWorkspaceRecords<AgentVersionRecord>('agentVersions'),
        listSimulationRecords(),
        listWorkspaceRecords<EvaluationResult>('evaluationResults'),
      ]);

      if (!active || currentRequest !== request) return;

      const availableAgents = agentRows.length ? agentRows : DEFAULT_AGENTS;

      setAgents(availableAgents);
      setVersions(versionRows);
      setRecords(executionRows);
      setEvaluations(evaluationRows);
      setSelectedAgentId((current) => current || availableAgents[0]?.id || '');
      setError(null);
      setLoading(false);
    };
    const onWorkspaceChange = (event: Event): void => {
      const storeName = (event as CustomEvent<{ storeName?: string }>).detail?.storeName;

      if (storeName && !['agents', 'agentVersions', 'evaluationResults'].includes(storeName))
        return;

      void refresh().catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to refresh agents.');
      });
    };

    window.addEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    void refresh().catch((cause: unknown) => {
      if (active) {
        setError(cause instanceof Error ? cause.message : 'Unable to load agents.');
        setLoading(false);
      }
    });

    return () => {
      active = false;
      window.removeEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    };
  }, []);

  const selectedAgent = agents.find((agent) => agent.id === selectedAgentId);
  const agentVersions = useMemo(
    () =>
      versions
        .filter((version) => version.agentId === selectedAgentId)
        .slice()
        .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)),
    [versions, selectedAgentId],
  );
  const agentExecutions = useMemo(
    () =>
      records
        .filter((record) => belongsToAgent(record, selectedAgentId))
        .slice()
        .sort(
          (left, right) =>
            Date.parse(right.execution.startedAt) - Date.parse(left.execution.startedAt),
        ),
    [records, selectedAgentId],
  );
  const agentEvaluations = useMemo(() => {
    const executionIds = new Set(agentExecutions.map((record) => record.execution.id));

    return evaluations
      .filter((result) => executionIds.has(result.executionId))
      .slice()
      .sort((left, right) => Date.parse(right.evaluatedAt) - Date.parse(left.evaluatedAt));
  }, [agentExecutions, evaluations]);
  const latestEvaluation = agentEvaluations[0];
  const latestVersion = agentVersions[0];

  const filteredExecutions = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return agentExecutions.filter((record) => {
      const matchesSearch =
        !normalizedSearch || record.execution.id.toLowerCase().includes(normalizedSearch);
      const matchesStatus = statuses.length === 0 || statuses.includes(record.execution.status);

      return matchesSearch && matchesStatus;
    });
  }, [agentExecutions, search, statuses]);
  const pageCount = Math.max(1, Math.ceil(filteredExecutions.length / pageSize));
  const safePageIndex = Math.min(pageIndex, pageCount - 1);
  const firstRow = filteredExecutions.length === 0 ? 0 : safePageIndex * pageSize + 1;
  const lastRow = Math.min((safePageIndex + 1) * pageSize, filteredExecutions.length);
  const tablePagination: PaginationState = { pageIndex: safePageIndex, pageSize };
  const [sorting, setSorting] = useState<SortingState>([{ id: 'startedAt', desc: true }]);
  const executionColumns = useMemo(() => createAgentExecutionColumns(), []);
  const executionTable = useTable({
    features: dataGridFeatures,
    columns: executionColumns,
    data: filteredExecutions,
    getRowId: (record: SimulationRecord) => record.execution.id,
    pageCount,
    state: { pagination: tablePagination, sorting },
    onPaginationChange: (updater) => {
      const next = typeof updater === 'function' ? updater(tablePagination) : updater;

      setPageIndex(next.pageIndex);

      if (next.pageSize !== pageSize) setPageSize(next.pageSize as (typeof PAGE_SIZES)[number]);
    },
    onSortingChange: setSorting,
  });

  function changeAgent(agentId: string): void {
    setSelectedAgentId(agentId);
    setSearch('');
    setStatuses([]);
    setPageIndex(0);
    setSorting([{ id: 'startedAt', desc: true }]);
  }

  return (
    <main className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          Workspace / Agents
        </p>
        <h1 className="text-2xl font-semibold">Agent registry</h1>
        <p className="text-sm text-muted-foreground">
          Inspect agent versions, evaluation outcomes and execution history.
        </p>
      </header>

      <section className="space-y-5">
        <div className="max-w-xl space-y-2">
          <label htmlFor="agent-selector" className="text-sm font-medium">
            Select agent
          </label>
          <Select
            value={selectedAgentId}
            onValueChange={changeAgent}
            disabled={loading || agents.length === 0}
          >
            <SelectTrigger id="agent-selector" className="w-full">
              <SelectValue placeholder={loading ? 'Loading agents…' : 'Choose an agent'} />
            </SelectTrigger>
            <SelectContent>
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={agent.id}>
                  <span className="flex items-center gap-2">
                    {agent.id === 'agent_groq' ? (
                      <Bot className="size-4" />
                    ) : (
                      <Cpu className="size-4" />
                    )}
                    {agent.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="space-y-4" aria-label="Loading agent registry">
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        ) : selectedAgent ? (
          <>
            <Card>
              <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <CardTitle className="flex items-center gap-2">
                    {selectedAgent.id === 'agent_groq' ? (
                      <Bot className="size-5" />
                    ) : (
                      <Cpu className="size-5" />
                    )}
                    {selectedAgent.name}
                  </CardTitle>
                  <CardDescription>{selectedAgent.description}</CardDescription>
                </div>
                <Badge variant="outline">
                  {selectedAgent.id === 'agent_groq' ? 'Groq' : 'Local simulation'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Versions</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums">
                      {agentVersions.length || (agentExecutions.length ? 1 : 0)}
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Executions</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums">
                      {agentExecutions.length}
                    </p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Evaluations</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums">
                      {agentEvaluations.length}
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <section className="space-y-2">
                    <h2 className="text-sm font-semibold">Latest evaluation</h2>
                    <div className="rounded-lg border p-4">
                      {latestEvaluation ? (
                        <dl className="space-y-3 text-sm">
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Result</dt>
                            <dd>
                              <Badge variant={latestEvaluation.passed ? 'default' : 'destructive'}>
                                {latestEvaluation.passed ? 'Passed' : 'Failed'}
                              </Badge>
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Suite</dt>
                            <dd className="text-right font-medium">{latestEvaluation.suiteId}</dd>
                          </div>
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Version</dt>
                            <dd className="text-right font-medium">
                              v{latestEvaluation.suiteVersion}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Date</dt>
                            <dd className="text-right tabular-nums">
                              <time dateTime={latestEvaluation.evaluatedAt}>
                                {new Date(latestEvaluation.evaluatedAt).toLocaleDateString()}
                              </time>
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Time</dt>
                            <dd className="text-right tabular-nums">
                              <time dateTime={latestEvaluation.evaluatedAt}>
                                {new Date(latestEvaluation.evaluatedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </time>
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          No evaluation result recorded for this agent.
                        </p>
                      )}
                    </div>
                  </section>

                  <section className="space-y-2">
                    <h2 className="text-sm font-semibold">Latest version</h2>
                    <div className="rounded-lg border p-4">
                      {latestVersion ? (
                        <dl className="space-y-3 text-sm">
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Version</dt>
                            <dd className="flex items-center gap-2 text-right font-medium">
                              v{latestVersion.version}
                              <Badge variant="secondary">Latest</Badge>
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Date</dt>
                            <dd className="text-right tabular-nums">
                              {latestVersion.createdAt
                                ? new Date(latestVersion.createdAt).toLocaleDateString()
                                : 'Unavailable'}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-6">
                            <dt className="text-muted-foreground">Time</dt>
                            <dd className="text-right tabular-nums">
                              {latestVersion.createdAt
                                ? new Date(latestVersion.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'Unavailable'}
                            </dd>
                          </div>
                          {latestVersion.promptVersion ? (
                            <div className="flex items-center justify-between gap-6">
                              <dt className="text-muted-foreground">Prompt version</dt>
                              <dd className="text-right">{latestVersion.promptVersion}</dd>
                            </div>
                          ) : null}
                          {latestVersion.instructionVersion ? (
                            <div className="flex items-center justify-between gap-6">
                              <dt className="text-muted-foreground">Instruction version</dt>
                              <dd className="text-right">{latestVersion.instructionVersion}</dd>
                            </div>
                          ) : null}
                          {latestVersion.toolDefinitionVersion ? (
                            <div className="flex items-center justify-between gap-6">
                              <dt className="text-muted-foreground">Tool definition version</dt>
                              <dd className="text-right">{latestVersion.toolDefinitionVersion}</dd>
                            </div>
                          ) : null}
                        </dl>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          A version is recorded when this agent runs for the first time.
                        </p>
                      )}
                    </div>
                  </section>
                </div>
              </CardContent>
            </Card>

            <section className="space-y-3">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Execution history</h2>
                  <p className="text-sm text-muted-foreground">
                    Search and inspect runs for this agent.
                  </p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground sm:mt-0 sm:shrink-0">
                  {agentExecutions.length.toLocaleString()} total executions
                </p>
              </div>

              <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(16rem,0.85fr)_minmax(16rem,1fr)] sm:items-center">
                <div className="relative min-w-0">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPageIndex(0);
                    }}
                    placeholder="Search execution ID…"
                    aria-label="Search execution ID"
                    className="pl-9"
                  />
                </div>
                <MultiSelect
                  value={statuses}
                  onValueChange={(values) => {
                    setStatuses(values as ExecutionStatus[]);
                    setPageIndex(0);
                  }}
                  options={[
                    'queued',
                    'running',
                    'waiting_approval',
                    'completed',
                    'failed',
                    'cancelled',
                  ].map((value) => ({
                    value,
                    label:
                      value === 'waiting_approval'
                        ? 'Waiting for human approval'
                        : value.charAt(0).toUpperCase() + value.slice(1),
                  }))}
                  placeholder="All statuses"
                  ariaLabel="Filter by execution status"
                  singleLine
                  maxCount={1}
                />
              </div>

              <DataGrid
                table={executionTable}
                recordCount={filteredExecutions.length}
                tableLayout={{
                  dense: true,
                  rowBorder: true,
                  headerBackground: false,
                  width: 'auto',
                }}
                emptyMessage={
                  agentExecutions.length === 0
                    ? 'No executions recorded for this agent yet.'
                    : 'No executions match these filters.'
                }
              >
                <DataGridContainer className="overflow-hidden rounded-lg border">
                  <ScrollArea className="w-full">
                    <DataGridTable />
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                </DataGridContainer>
              </DataGrid>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    Showing {firstRow}–{lastRow} of {filteredExecutions.length.toLocaleString()}
                  </span>
                  <Select
                    value={String(pageSize)}
                    onValueChange={(value) => {
                      setPageSize(Number(value) as (typeof PAGE_SIZES)[number]);
                      setPageIndex(0);
                    }}
                  >
                    <SelectTrigger className="h-8 w-20" aria-label="Rows per page">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAGE_SIZES.map((size) => (
                        <SelectItem key={size} value={String(size)}>
                          {size}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span>Rows per page</span>
                </div>
                {pageCount > 1 ? (
                  <Pagination className="mx-0 w-auto justify-start sm:justify-end">
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
                          href="#"
                          aria-disabled={safePageIndex === 0}
                          className={
                            safePageIndex === 0 ? 'pointer-events-none opacity-50' : undefined
                          }
                          onClick={(event) => {
                            event.preventDefault();
                            setPageIndex((current) => Math.max(0, current - 1));
                          }}
                        />
                      </PaginationItem>
                      <PaginationItem>
                        <span className="px-2 text-xs text-muted-foreground">
                          Page {safePageIndex + 1} of {pageCount}
                        </span>
                      </PaginationItem>
                      <PaginationItem>
                        <PaginationNext
                          href="#"
                          aria-disabled={safePageIndex >= pageCount - 1}
                          className={
                            safePageIndex >= pageCount - 1
                              ? 'pointer-events-none opacity-50'
                              : undefined
                          }
                          onClick={(event) => {
                            event.preventDefault();
                            setPageIndex((current) => Math.min(pageCount - 1, current + 1));
                          }}
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                ) : null}
              </div>
            </section>
          </>
        ) : !loading && !error ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No agents are registered yet.
            </CardContent>
          </Card>
        ) : null}
      </section>
    </main>
  );
}
