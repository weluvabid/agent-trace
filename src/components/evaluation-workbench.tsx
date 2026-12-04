'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type SortingState,
} from '@tanstack/react-table';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  ChevronDown,
  Plus,
  Save,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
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
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import {
  formatAssertionType,
  formatExecutionStatus,
  formatToolName,
  formatTraceEventType,
  parseToolEvidence,
  TOOL_PRESENTATION,
} from '@/lib/observability-labels';
import type { ExecutionViewModel, SimulationRecord } from '@/runtime/contracts';
import { indexedDbExecutionRepository } from '@/persistence/repository';
import { addWorkspaceRecord, listWorkspaceRecords } from '@/persistence/workspace';
import { evaluateExecution, MAX_EVALUATION_ASSERTIONS } from '@/evaluation/evaluate';
import { initialEvaluationSuites } from '@/evaluation/suites';
import type {
  Assertion,
  EvaluationResult,
  EvaluationSuite,
  ExecutionStatus,
  TraceEventType,
} from '@/domain/model';

type AssertionType = Assertion['type'];

const assertionTypes: readonly AssertionType[] = [
  'required_tool',
  'forbidden_tool',
  'required_event',
  'max_duration',
  'output_contains',
];
const eventTypes: readonly TraceEventType[] = [
  'input',
  'planning',
  'context_retrieval',
  'tool_call',
  'tool_result',
  'reasoning_summary',
  'approval_requested',
  'approval_resolved',
  'output',
  'error',
];

function newAssertion(type: AssertionType): Assertion {
  switch (type) {
    case 'required_tool':
      return { type, tool: 'search_knowledge_base' };
    case 'forbidden_tool':
      return { type, tool: 'delete_account' };
    case 'required_event':
      return { type, event: 'output' };
    case 'max_duration':
      return { type, milliseconds: 5_000 };
    case 'output_contains':
      return { type, value: 'required phrase' };
  }
}

function isAssertionValid(assertion: Assertion): boolean {
  switch (assertion.type) {
    case 'required_tool':
    case 'forbidden_tool':
      return assertion.tool.trim().length > 0;
    case 'required_event':
      return eventTypes.includes(assertion.event);
    case 'max_duration':
      return Number.isFinite(assertion.milliseconds) && assertion.milliseconds >= 0;
    case 'output_contains':
      return assertion.value.trim().length > 0;
  }
}

function assertionValue(assertion: Assertion): string {
  switch (assertion.type) {
    case 'required_tool':
    case 'forbidden_tool':
      return formatToolName(assertion.tool);
    case 'required_event':
      return formatTraceEventType(assertion.event);
    case 'max_duration':
      return `${assertion.milliseconds} ms`;
    case 'output_contains':
      return assertion.value;
  }
}

const terminalStatuses = new Set<ExecutionStatus>(['completed', 'failed', 'cancelled']);

function durationOf(scenario: ExecutionViewModel): number | undefined {
  const { completedAt, status } = scenario.execution;

  if (!terminalStatuses.has(status) || !completedAt) {
    return undefined;
  }

  const duration = Date.parse(completedAt) - Date.parse(scenario.execution.startedAt);

  return Number.isFinite(duration) && duration >= 0 ? duration : undefined;
}

function timestampLabel(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

interface EvaluationHistoryRow {
  readonly id: string;
  readonly result: EvaluationResult;
  readonly status: 'passed' | 'failed';
  readonly executionId: string;
  readonly suite: string;
  readonly suiteVersion: number;
  readonly assertionScore: string;
  readonly agentVersion: string;
  readonly evaluatedAt: number;
}

const evaluationStatuses = ['passed', 'failed'] as const;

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

function evaluationSuiteKey(result: EvaluationResult): string {
  return `${result.suiteId}:v${result.suiteVersion}`;
}

function evaluationSuiteLabel(key: string, results: readonly EvaluationResult[]): string {
  const result = results.find((item) => evaluationSuiteKey(item) === key);

  return result ? `${result.suiteSnapshot?.name ?? result.suiteId} · v${result.suiteVersion}` : key;
}

export function EvaluationWorkbench() {
  const [suites, setSuites] = useState<readonly EvaluationSuite[]>(initialEvaluationSuites);
  const [suiteKey, setSuiteKey] = useState(
    `${initialEvaluationSuites[0].id}:v${initialEvaluationSuites[0].version}`,
  );
  const [records, setRecords] = useState<SimulationRecord[]>([]);
  const [executionId, setExecutionId] = useState('');
  const [creating, setCreating] = useState(false);
  const [creatingVersion, setCreatingVersion] = useState(false);
  const [evaluationOpen, setEvaluationOpen] = useState(false);
  const [evaluationMode, setEvaluationMode] = useState<'new' | 'inspect'>('new');
  const [assertionsOpen, setAssertionsOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftAssertions, setDraftAssertions] = useState<readonly Assertion[]>([]);
  const [results, setResults] = useState<readonly EvaluationResult[]>([]);
  const [activeResultId, setActiveResultId] = useState<string>();
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatuses, setHistoryStatuses] = useState<string[]>([]);
  const [historySuites, setHistorySuites] = useState<string[]>([]);
  const historySuiteAnchor = useComboboxAnchor();
  const [historyPagination, setHistoryPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  });
  const [historySorting, setHistorySorting] = useState<SortingState>([
    { id: 'evaluatedAt', desc: true },
  ]);

  useEffect(() => {
    let cancelled = false;
    const channel = new BroadcastChannel('agenttrace-workspace');

    const refreshExecutions = async (): Promise<void> => {
      const storedRecords = await indexedDbExecutionRepository.list();

      if (cancelled) return;

      setRecords(storedRecords);
      setExecutionId((current) =>
        current && storedRecords.some((record) => record.execution.id === current)
          ? current
          : ((
              storedRecords.find((record) => terminalStatuses.has(record.execution.status)) ??
              storedRecords[0]
            )?.execution.id ?? ''),
      );
    };

    const handleWorkspaceUpdate = (): void => {
      refreshExecutions().catch((cause: unknown) => {
        if (!cancelled) {
          setPersistenceError(
            cause instanceof Error ? cause.message : 'Unable to refresh local executions.',
          );
        }
      });
    };

    channel.addEventListener('message', handleWorkspaceUpdate);
    Promise.all([
      refreshExecutions(),
      listWorkspaceRecords<{ id: string; suite: EvaluationSuite }>('evaluationSuites'),
      listWorkspaceRecords<EvaluationResult>('evaluationResults'),
    ])
      .then(([, storedSuites, storedResults]) => {
        if (cancelled) return;

        if (storedSuites.length) {
          const restored = storedSuites.map((item) => item.suite);
          const suiteMap = new Map(
            [...initialEvaluationSuites, ...restored].map((item) => [
              `${item.id}:v${item.version}`,
              item,
            ]),
          );

          setSuites([...suiteMap.values()]);
        }

        setResults(
          storedResults.sort(
            (left, right) => Date.parse(right.evaluatedAt) - Date.parse(left.evaluatedAt),
          ),
        );
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setPersistenceError(
            cause instanceof Error ? cause.message : 'Unable to load the local workspace.',
          );
        }
      });

    return () => {
      cancelled = true;
      channel.removeEventListener('message', handleWorkspaceUpdate);
      channel.close();
    };
  }, []);

  const suite = suites.find((item) => `${item.id}:v${item.version}` === suiteKey) ?? suites[0];
  const storedRecord = records.find((item) => item.execution.id === executionId);
  const scenario: ExecutionViewModel = storedRecord
    ? {
        id: storedRecord.execution.id,
        title: 'Generated local execution',
        description: `Seed ${storedRecord.seed} · ${storedRecord.algorithmVersion}`,
        execution: storedRecord.execution,
        events: storedRecord.events,
      }
    : {
        id: 'no-execution',
        title: 'No persisted execution selected',
        description: 'Run a simulation from the execution explorer first.',
        execution: {
          id: '',
          agentVersionId: '',
          status: 'queued',
          startedAt: new Date(0).toISOString(),
          isSimulated: true,
        },
        events: [],
      };
  const duration = storedRecord ? durationOf(scenario) : undefined;
  const activeResult = results.find((result) => result.id === activeResultId);
  const passCount = results.filter((result) => result.passed).length;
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
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.executionId}</span>,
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
            {timestampLabel(row.original.result.evaluatedAt)}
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
              const result = row.original.result;

              setSuiteKey(`${result.suiteId}:v${result.suiteVersion}`);
              setExecutionId(result.executionId);
              setActiveResultId(result.id);
              setEvaluationMode('inspect');
              setAssertionsOpen(false);
              setEvaluationOpen(true);
            }}
          >
            Inspect
          </Button>
        ),
        size: 90,
        enableSorting: false,
      },
    ],
    [],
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
  const historyPages = pageItems(safeHistoryPageIndex + 1, historyPageCount);
  const changeHistoryPage = (page: number): void => {
    setHistoryPagination((current) => ({ ...current, pageIndex: page - 1 }));
  };

  async function saveSuite(): Promise<void> {
    const name = draftName.trim();

    if (
      !name ||
      draftAssertions.length === 0 ||
      draftAssertions.length > MAX_EVALUATION_ASSERTIONS
    ) {
      return;
    }

    const nextSuite: EvaluationSuite = {
      id: creatingVersion ? suite.id : `suite_${crypto.randomUUID()}`,
      version: creatingVersion ? suite.version + 1 : 1,
      name,
      assertions: draftAssertions.map((item) => ({ ...item })),
    };

    setPersistenceError(null);

    try {
      await addWorkspaceRecord('evaluationSuites', {
        id: `${nextSuite.id}:v${nextSuite.version}`,
        suite: nextSuite,
      });
    } catch (cause) {
      setPersistenceError(
        cause instanceof Error ? cause.message : 'Unable to save evaluation suite.',
      );

      return;
    }

    setSuites((current) => [...current, nextSuite]);
    setSuiteKey(`${nextSuite.id}:v${nextSuite.version}`);
    setCreating(false);
    setCreatingVersion(false);
    setDraftName('');
    setDraftAssertions([]);
    setActiveResultId(undefined);
  }

  async function runEvaluation(): Promise<void> {
    if (duration === undefined) {
      return;
    }

    if (!storedRecord) return;

    const result = evaluateExecution(
      scenario.execution.id,
      suite,
      scenario.events,
      duration,
      undefined,
      {
        executionStatus: scenario.execution.status,
        agentVersionId: scenario.execution.agentVersionId,
        executionStartedAt: scenario.execution.startedAt,
        executionCompletedAt: scenario.execution.completedAt,
        configHash: storedRecord.configHash,
        algorithmVersion: storedRecord.algorithmVersion,
      },
    );

    setPersistenceError(null);

    try {
      await addWorkspaceRecord('evaluationResults', result);
    } catch (cause) {
      setPersistenceError(
        cause instanceof Error ? cause.message : 'Unable to persist evaluation result.',
      );

      return;
    }

    setResults((current) => [result, ...current]);
    setHistoryPagination((current) => ({ ...current, pageIndex: 0 }));
    setActiveResultId(result.id);
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      {persistenceError ? (
        <p role="alert" className="text-sm text-destructive">
          {persistenceError}
        </p>
      ) : null}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs text-muted-foreground">QUALITY / EVALUATION</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Evaluation workbench</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Run deterministic, versioned assertions against recorded agent executions.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 self-start sm:w-auto sm:flex-row">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => {
              setDraftName('New evaluation suite');
              setDraftAssertions([newAssertion('required_event')]);
              setCreatingVersion(false);
              setCreating(true);
            }}
          >
            <Plus className="mr-2 size-4" /> New suite
          </Button>
          <Button
            type="button"
            className="w-full sm:w-auto"
            onClick={() => {
              setActiveResultId(undefined);
              setEvaluationMode('new');
              setAssertionsOpen(false);
              setEvaluationOpen(true);
            }}
          >
            <ClipboardCheck className="mr-2 size-4" /> New evaluation
          </Button>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Suite versions</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{suites.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Immutable snapshots</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Assertions</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {suites.reduce((total, item) => total + item.assertions.length, 0)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Across suite versions</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Overall pass rate</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {results.length ? `${Math.round((passCount / results.length) * 100)}%` : '—'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {results.length} persisted evaluations
            </p>
          </CardContent>
        </Card>
      </section>

      <Dialog
        open={creating}
        onOpenChange={(open) => {
          setCreating(open);

          if (!open) {
            setCreatingVersion(false);
            setSaving(false);
          }
        }}
      >
        <DialogContent className="flex max-h-[90dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-6 py-5 text-left sm:px-7">
            <DialogTitle>
              {creatingVersion
                ? `Create ${suite.name} v${suite.version + 1}`
                : 'Create evaluation suite'}
            </DialogTitle>
            <DialogDescription>
              Define deterministic checks for recorded agent behaviour. Saving creates an immutable
              suite version.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              setSaving(true);
              saveSuite()
                .catch((cause: unknown) => {
                  setPersistenceError(
                    cause instanceof Error ? cause.message : 'Unable to save evaluation suite.',
                  );
                })
                .finally(() => setSaving(false));
            }}
          >
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5 sm:px-7">
              <FieldSet>
                <FieldLegend>Suite details</FieldLegend>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="evaluation-suite-name">Suite name</FieldLabel>
                    <Input
                      id="evaluation-suite-name"
                      value={draftName}
                      maxLength={80}
                      onChange={(event) => setDraftName(event.target.value)}
                      placeholder="e.g. Research quality baseline"
                      required
                    />
                    <FieldDescription>
                      {creatingVersion
                        ? 'This creates a new immutable version; previous versions remain unchanged.'
                        : 'Give this collection of behavioural checks a clear, reusable name.'}
                    </FieldDescription>
                  </Field>
                </FieldGroup>
              </FieldSet>
              <FieldSet>
                <FieldLegend>
                  Assertions ({draftAssertions.length}/{MAX_EVALUATION_ASSERTIONS})
                </FieldLegend>
                <FieldDescription>
                  Each assertion is evaluated against the selected execution trace.
                </FieldDescription>
                <FieldGroup className="max-h-none gap-3 overflow-y-visible pr-1 lg:max-h-[360px] lg:overflow-y-auto">
                  {draftAssertions.map((assertion, index) => (
                    <AssertionEditor
                      key={index}
                      assertion={assertion}
                      onChange={(next) =>
                        setDraftAssertions((current) =>
                          current.map((item, itemIndex) => (itemIndex === index ? next : item)),
                        )
                      }
                      onRemove={() =>
                        setDraftAssertions((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                    />
                  ))}
                  <div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={draftAssertions.length >= MAX_EVALUATION_ASSERTIONS}
                      onClick={() =>
                        setDraftAssertions((current) =>
                          current.length >= MAX_EVALUATION_ASSERTIONS
                            ? current
                            : [...current, newAssertion('required_event')],
                        )
                      }
                    >
                      <Plus className="mr-1 size-3.5" /> Add assertion
                    </Button>
                  </div>
                </FieldGroup>
              </FieldSet>
            </div>
            <DialogFooter className="shrink-0 border-t px-6 py-4 sm:px-7">
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  saving ||
                  !draftName.trim() ||
                  draftAssertions.length === 0 ||
                  draftAssertions.length > MAX_EVALUATION_ASSERTIONS ||
                  !draftAssertions.every(isAssertionValid)
                }
              >
                <Save className="mr-2 size-4" />
                {saving ? 'Saving…' : creatingVersion ? 'Save new version' : 'Save suite'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={evaluationOpen}
        onOpenChange={(open) => {
          setEvaluationOpen(open);

          if (!open) {
            setEvaluationMode('new');
            setAssertionsOpen(false);
          }
        }}
      >
        <DialogContent className="flex h-[min(92dvh,900px)] w-[calc(100%-1rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100%-3rem)]">
          <DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 text-left sm:px-6">
            <DialogTitle>
              {evaluationMode === 'inspect' ? 'Evaluation details' : 'Run evaluation'}
            </DialogTitle>
            <DialogDescription>
              {evaluationMode === 'inspect'
                ? 'Inspect the immutable result, execution provenance and assertion evidence.'
                : 'Choose a versioned suite and a persisted execution to evaluate.'}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Evaluation configuration</h3>
                {evaluationMode === 'inspect' && activeResult ? (
                  <Badge variant={activeResult.passed ? 'default' : 'destructive'}>
                    {activeResult.passed ? 'PASSED' : 'FAILED'}
                  </Badge>
                ) : null}
              </div>

              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <Field className="min-w-0">
                  <FieldLabel htmlFor="evaluation-suite">Suite</FieldLabel>
                  <Select
                    value={suiteKey}
                    disabled={evaluationMode === 'inspect'}
                    onValueChange={(value) => {
                      setSuiteKey(value);
                      setActiveResultId(undefined);
                    }}
                  >
                    <SelectTrigger id="evaluation-suite" className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {suites.map((item) => (
                        <SelectItem
                          key={`${item.id}:v${item.version}`}
                          value={`${item.id}:v${item.version}`}
                        >
                          {item.name} · v{item.version}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field className="min-w-0">
                  <FieldLabel htmlFor="evaluation-execution">Execution</FieldLabel>
                  <Select
                    value={
                      evaluationMode === 'inspect'
                        ? (activeResult?.executionId ?? executionId)
                        : executionId
                    }
                    disabled={evaluationMode === 'inspect'}
                    onValueChange={(value) => {
                      setExecutionId(value);
                      setActiveResultId(undefined);
                    }}
                  >
                    <SelectTrigger id="evaluation-execution" className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {records.map((item) => (
                        <SelectItem key={item.execution.id} value={item.execution.id}>
                          {item.execution.id} · {formatExecutionStatus(item.execution.status)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <div className="rounded-lg border bg-muted/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {evaluationMode === 'inspect' ? 'Recorded execution' : scenario.title}
                  </span>
                  <Badge variant="outline">
                    {formatExecutionStatus(
                      evaluationMode === 'inspect'
                        ? (activeResult?.executionStatus ?? scenario.execution.status)
                        : scenario.execution.status,
                    )}
                  </Badge>
                </div>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                  {evaluationMode === 'inspect' ? activeResult?.executionId : scenario.execution.id}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {evaluationMode === 'inspect'
                    ? `${activeResult?.traceSnapshot?.length ?? 0} events · ${activeResult?.durationMs === undefined ? 'Duration unavailable' : `${activeResult.durationMs.toLocaleString()} ms`}`
                    : `${scenario.events.length} events · ${scenario.events.filter((event) => event.type === 'tool_call').length} tool calls · ${duration === undefined ? 'Duration unavailable' : `${duration.toLocaleString()} ms`}`}
                </p>
              </div>

              <Collapsible
                open={assertionsOpen}
                onOpenChange={setAssertionsOpen}
                className="rounded-lg border"
              >
                <div className="flex items-center justify-between gap-3 p-3 sm:p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      Assertions in v{activeResult?.suiteVersion ?? suite.version}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {activeResult?.suiteSnapshot?.assertions.length ?? suite.assertions.length}{' '}
                      deterministic checks
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {evaluationMode === 'new' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDraftName(suite.name);
                          setDraftAssertions(suite.assertions.map((item) => ({ ...item })));
                          setCreatingVersion(true);
                          setEvaluationOpen(false);
                          setCreating(true);
                        }}
                      >
                        <Plus className="mr-1 size-3.5" /> New version
                      </Button>
                    ) : null}
                    <Badge variant="secondary">
                      {activeResult?.suiteSnapshot?.assertions.length ?? suite.assertions.length}
                    </Badge>
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Toggle assertions"
                      >
                        <ChevronDown className="size-4 transition-transform data-[state=open]:rotate-180" />
                      </Button>
                    </CollapsibleTrigger>
                  </div>
                </div>
                <CollapsibleContent className="border-t px-3 py-3 sm:px-4">
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {(activeResult?.suiteSnapshot?.assertions ?? suite.assertions).map(
                      (assertion, index) => (
                        <div
                          key={`${activeResult?.suiteId ?? suite.id}:${activeResult?.suiteVersion ?? suite.version}:${index}`}
                          className="flex min-w-0 items-start gap-2 rounded-md border px-3 py-2"
                        >
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 text-xs font-medium">
                            {formatAssertionType(assertion.type)}
                          </span>
                          <span className="ml-auto min-w-0 break-words text-right text-xs text-muted-foreground">
                            {assertionValue(assertion)}
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </section>

            <Separator />

            <section className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Evaluation result</h3>
                  <p className="text-xs text-muted-foreground">
                    {activeResult
                      ? `${activeResult.suiteId} · v${activeResult.suiteVersion} · ${timestampLabel(activeResult.evaluatedAt)}`
                      : 'Run the selected suite to inspect assertion-level evidence.'}
                  </p>
                </div>
                {activeResult ? (
                  <Badge variant={activeResult.passed ? 'default' : 'destructive'}>
                    {activeResult.passed ? 'PASSED' : 'FAILED'}
                  </Badge>
                ) : (
                  <Badge variant="secondary">Not run</Badge>
                )}
              </div>

              {activeResult ? (
                <>
                  <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">Passed</p>
                      <p className="mt-1 text-xl font-semibold tabular-nums">
                        {activeResult.assertions.filter((item) => item.passed).length}/
                        {activeResult.assertions.length}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">Execution</p>
                      <p className="mt-1 break-all font-mono text-xs">{activeResult.executionId}</p>
                    </div>
                  </div>

                  <div className="rounded-lg border p-3 text-xs">
                    <p className="font-medium">Evaluation provenance</p>
                    <dl className="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">Agent version</dt>
                        <dd className="mt-0.5 break-all font-mono">
                          {activeResult.agentVersionId ?? 'Legacy result'}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">Evaluator</dt>
                        <dd className="mt-0.5 break-all font-mono">
                          {activeResult.evaluatorVersion ?? 'Legacy result'}
                        </dd>
                      </div>
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="text-muted-foreground">Trace fingerprint</dt>
                        <dd className="mt-0.5 break-all font-mono">
                          {activeResult.traceFingerprint ?? 'Not captured for this result'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="space-y-2">
                    {activeResult.assertions.map((item, index) => {
                      const expectedTools = parseToolEvidence(item.expected);
                      const observedTools = parseToolEvidence(item.actual);

                      return (
                        <div key={`${activeResult.id}:${index}`} className="rounded-lg border p-3">
                          <div className="flex min-w-0 items-center gap-2">
                            {item.passed ? (
                              <Check className="size-4 shrink-0 text-emerald-400" />
                            ) : (
                              <X className="size-4 shrink-0 text-red-400" />
                            )}
                            <span className="min-w-0 break-all font-mono text-xs">
                              {formatAssertionType(item.assertion.type)}
                            </span>
                            <Badge variant="outline" className="ml-auto shrink-0">
                              {item.passed ? 'Pass' : 'Fail'}
                            </Badge>
                          </div>
                          <div className="mt-2 grid min-w-0 gap-2 text-xs sm:grid-cols-2">
                            <div className="min-w-0">
                              <p className="text-muted-foreground">Expected</p>
                              {expectedTools.length > 0 ? (
                                <>
                                  <div className="mt-1 hidden flex-wrap gap-1.5 sm:flex">
                                    {expectedTools.map((tool) => (
                                      <Tooltip key={tool}>
                                        <TooltipTrigger asChild>
                                          <Badge variant="outline">{formatToolName(tool)}</Badge>
                                        </TooltipTrigger>
                                        <TooltipContent className="max-w-[min(90vw,28rem)]">
                                          <p>
                                            {
                                              TOOL_PRESENTATION[
                                                tool as keyof typeof TOOL_PRESENTATION
                                              ].description
                                            }
                                          </p>
                                          <p className="mt-1 font-mono text-[11px] opacity-75">
                                            {tool}
                                          </p>
                                        </TooltipContent>
                                      </Tooltip>
                                    ))}
                                  </div>
                                  <div className="mt-1 sm:hidden">
                                    <Popover>
                                      <PopoverTrigger asChild>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 text-xs"
                                        >
                                          {expectedTools.length} expected{' '}
                                          {expectedTools.length === 1 ? 'tool' : 'tools'}
                                        </Button>
                                      </PopoverTrigger>
                                      <PopoverContent
                                        align="start"
                                        className="max-w-[min(90vw,20rem)]"
                                      >
                                        <PopoverTitle>Expected tools</PopoverTitle>
                                        <div className="mt-2 space-y-2">
                                          {expectedTools.map((tool) => (
                                            <div key={tool} className="min-w-0">
                                              <p className="text-sm font-medium">
                                                {formatToolName(tool)}
                                              </p>
                                              <p className="text-xs text-muted-foreground">
                                                {
                                                  TOOL_PRESENTATION[
                                                    tool as keyof typeof TOOL_PRESENTATION
                                                  ].description
                                                }
                                              </p>
                                              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                                                {tool}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      </PopoverContent>
                                    </Popover>
                                  </div>
                                </>
                              ) : (
                                <p className="mt-0.5 break-words">{item.expected}</p>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-muted-foreground">Observed</p>
                              {observedTools.length > 0 ? (
                                <>
                                  <div className="mt-1 hidden flex-wrap gap-1.5 sm:flex">
                                    {observedTools.map((tool) => (
                                      <Tooltip key={tool}>
                                        <TooltipTrigger asChild>
                                          <Badge variant="outline">{formatToolName(tool)}</Badge>
                                        </TooltipTrigger>
                                        <TooltipContent className="max-w-[min(90vw,28rem)]">
                                          <p>
                                            {
                                              TOOL_PRESENTATION[
                                                tool as keyof typeof TOOL_PRESENTATION
                                              ].description
                                            }
                                          </p>
                                          <p className="mt-1 font-mono text-[11px] opacity-75">
                                            {tool}
                                          </p>
                                        </TooltipContent>
                                      </Tooltip>
                                    ))}
                                  </div>
                                  <div className="mt-1 sm:hidden">
                                    <Popover>
                                      <PopoverTrigger asChild>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 text-xs"
                                        >
                                          {observedTools.length} observed{' '}
                                          {observedTools.length === 1 ? 'tool' : 'tools'}
                                        </Button>
                                      </PopoverTrigger>
                                      <PopoverContent
                                        align="start"
                                        className="max-w-[min(90vw,20rem)]"
                                      >
                                        <PopoverTitle>Observed tools</PopoverTitle>
                                        <div className="mt-2 space-y-2">
                                          {observedTools.map((tool) => (
                                            <div key={tool} className="min-w-0">
                                              <p className="text-sm font-medium">
                                                {formatToolName(tool)}
                                              </p>
                                              <p className="text-xs text-muted-foreground">
                                                {
                                                  TOOL_PRESENTATION[
                                                    tool as keyof typeof TOOL_PRESENTATION
                                                  ].description
                                                }
                                              </p>
                                              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                                                {tool}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      </PopoverContent>
                                    </Popover>
                                  </div>
                                </>
                              ) : (
                                <p className="mt-0.5 break-words">{item.actual}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="flex min-h-40 flex-col items-center justify-center rounded-lg border border-dashed px-5 text-center">
                  <ClipboardCheck className="size-7 text-muted-foreground" />
                  <p className="mt-3 text-sm font-medium">No evaluation result yet</p>
                  <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                    Run the selected suite against a completed execution. The recorded result and
                    assertion evidence will appear here.
                  </p>
                </div>
              )}
            </section>
          </div>

          <DialogFooter className="shrink-0 border-t px-4 py-3 sm:px-6">
            <Button type="button" variant="outline" onClick={() => setEvaluationOpen(false)}>
              Close
            </Button>
            {evaluationMode === 'new' ? (
              <Button
                type="button"
                disabled={duration === undefined || !storedRecord}
                onClick={() => {
                  runEvaluation().catch((cause: unknown) =>
                    setPersistenceError(
                      cause instanceof Error
                        ? cause.message
                        : 'Unable to persist evaluation result.',
                    ),
                  );
                }}
              >
                <ClipboardCheck className="mr-2 size-4" /> Run evaluation
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Evaluation history</CardTitle>
          <p className="text-xs text-muted-foreground">
            Immutable result snapshots persisted in this browser. Each row represents a distinct
            evaluation run.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2">
            <div className="flex min-w-0 flex-col gap-2 xl:flex-row xl:items-center">
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative w-full min-w-0 sm:max-w-md">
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
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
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
                      {evaluationStatuses.map((status) => (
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
                      className="min-h-9 w-full flex-nowrap overflow-hidden sm:w-[min(22rem,40vw)]"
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
      <p className="text-center text-xs text-muted-foreground">
        <ShieldCheck className="mr-1 inline size-3.5" /> Evaluations use recorded trace evidence
        only. No provider calls or model-generated judgements.
      </p>
    </div>
  );
}

function AssertionEditor({
  assertion,
  onChange,
  onRemove,
}: {
  assertion: Assertion;
  onChange: (assertion: Assertion) => void;
  onRemove: () => void;
}) {
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-center">
      <Select
        value={assertion.type}
        onValueChange={(value) => onChange(newAssertion(value as AssertionType))}
      >
        <SelectTrigger aria-label="Assertion type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {assertionTypes.map((type) => (
            <SelectItem key={type} value={type}>
              {formatAssertionType(type)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {assertion.type === 'required_event' ? (
        <Select
          value={assertion.event}
          onValueChange={(value) => onChange({ ...assertion, event: value as TraceEventType })}
        >
          <SelectTrigger aria-label="Required event type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {eventTypes.map((type) => (
              <SelectItem key={type} value={type}>
                {formatTraceEventType(type)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : assertion.type === 'max_duration' ? (
        <Input
          aria-label="Maximum duration in milliseconds"
          type="number"
          min="0"
          value={assertion.milliseconds}
          onChange={(event) => onChange({ ...assertion, milliseconds: Number(event.target.value) })}
        />
      ) : (
        <Input
          aria-label={assertion.type === 'output_contains' ? 'Required output text' : 'Tool name'}
          value={assertion.type === 'output_contains' ? assertion.value : assertion.tool}
          onChange={(event) =>
            onChange(
              assertion.type === 'output_contains'
                ? { ...assertion, value: event.target.value }
                : { ...assertion, tool: event.target.value },
            )
          }
        />
      )}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Remove assertion"
        onClick={onRemove}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}
