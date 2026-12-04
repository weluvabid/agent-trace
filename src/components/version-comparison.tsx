'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GitCompareArrows,
  Info,
  Minus,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { compareEvaluations, compareTraces } from '@/comparison/compare';
import { useExecutionRecords } from '@/hooks/use-execution-records';
import type { SimulationRecord } from '@/runtime/contracts';
import type { EvaluationSuite, Execution, TraceEvent } from '@/domain/model';
import { initialEvaluationSuites } from '@/evaluation/suites';
import { evaluateExecution } from '@/evaluation/evaluate';
import { listWorkspaceRecords } from '@/persistence/workspace';
import {
  EVENT_PRESENTATION,
  TOOL_PRESENTATION,
  formatExecutionStatus,
  formatToolName,
  formatTraceEventType,
  parseToolEvidence,
} from '@/lib/observability-labels';

function durationMs(startedAt: string, completedAt?: string): number {
  if (!completedAt) {
    return 0;
  }

  return Math.max(0, Date.parse(completedAt) - Date.parse(startedAt));
}

function formatDuration(value: number): string {
  return value < 1_000 ? `${value.toFixed(0)} ms` : `${(value / 1_000).toFixed(2)} s`;
}

function shortExecutionId(id: string): string {
  return id.length > 22 ? `${id.slice(0, 12)}…${id.slice(-6)}` : id;
}

function formatExecutionDate(value: string): string {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? 'Unknown time'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function executionOptionLabel(record: SimulationRecord | undefined): string {
  if (!record) return 'Select an execution';

  return `${shortExecutionId(record.execution.id)} · ${formatExecutionStatus(record.execution.status)} · ${formatExecutionDate(record.execution.startedAt)}`;
}

function assertionLabel(assertion: EvaluationSuite['assertions'][number]): string {
  switch (assertion.type) {
    case 'required_tool':
      return `Required tool: ${formatToolName(assertion.tool)}`;
    case 'forbidden_tool':
      return `Forbidden tool: ${formatToolName(assertion.tool)}`;
    case 'required_event':
      return `Required event: ${formatTraceEventType(assertion.event)}`;
    case 'max_duration':
      return `Maximum duration: ${assertion.milliseconds} ms`;
    case 'output_contains':
      return `Output contains: "${assertion.value}"`;
  }
}

export function VersionComparison() {
  const [suites, setSuites] = useState<readonly EvaluationSuite[]>(initialEvaluationSuites);
  const [suiteKey, setSuiteKey] = useState(
    `${initialEvaluationSuites[0].id}:v${initialEvaluationSuites[0].version}`,
  );
  const { records, error: executionLoadError } = useExecutionRecords();
  const [selectedBaselineId, setSelectedBaselineId] = useState('');
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [suiteLoadError, setSuiteLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    listWorkspaceRecords<{ id: string; suite: EvaluationSuite }>('evaluationSuites')
      .then((storedSuites) => {
        if (cancelled) return;

        const suiteMap = new Map(
          [...initialEvaluationSuites, ...storedSuites.map((item) => item.suite)].map((item) => [
            `${item.id}:v${item.version}`,
            item,
          ]),
        );

        setSuites([...suiteMap.values()]);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setSuiteLoadError(
            cause instanceof Error ? cause.message : 'Unable to load evaluation suites.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const suite = suites.find((item) => `${item.id}:v${item.version}` === suiteKey) ?? suites[0];
  const eligibleRecords = records.filter(
    (item) =>
      ['completed', 'failed', 'cancelled'].includes(item.execution.status) &&
      Boolean(item.execution.completedAt),
  );
  const baselineId = eligibleRecords.some((record) => record.execution.id === selectedBaselineId)
    ? selectedBaselineId
    : (eligibleRecords[0]?.execution.id ?? '');
  const candidateId = eligibleRecords.some(
    (record) => record.execution.id === selectedCandidateId && record.execution.id !== baselineId,
  )
    ? selectedCandidateId
    : (eligibleRecords.find((record) => record.execution.id !== baselineId)?.execution.id ?? '');
  const loadError = executionLoadError ?? suiteLoadError;
  const baselineRecord = records.find((item) => item.execution.id === baselineId);
  const candidateRecord = records.find((item) => item.execution.id === candidateId);
  const emptyRun: {
    readonly agentName: string;
    readonly agentVersion: string;
    readonly agentVersionId: string;
    readonly configurationHash: string;
    readonly execution: Execution;
    readonly events: readonly TraceEvent[];
  } = {
    agentName: 'No execution selected',
    agentVersion: '—',
    agentVersionId: '—',
    configurationHash: '—',
    execution: {
      id: '',
      agentVersionId: '',
      status: 'queued',
      startedAt: new Date(0).toISOString(),
      isSimulated: true,
    },
    events: [],
  };
  const toRun = (record: SimulationRecord | undefined) =>
    record
      ? {
          agentName: 'Local simulation',
          agentVersion: record.algorithmVersion,
          agentVersionId: record.execution.agentVersionId,
          configurationHash: record.configHash,
          execution: record.execution,
          events: record.events,
        }
      : emptyRun;
  const baseline = toRun(baselineRecord);
  const candidate = toRun(candidateRecord);
  const baselineDuration = durationMs(baseline.execution.startedAt, baseline.execution.completedAt);
  const candidateDuration = durationMs(
    candidate.execution.startedAt,
    candidate.execution.completedAt,
  );

  const baselineEvents = baselineRecord?.events ?? [];
  const candidateEvents = candidateRecord?.events ?? [];
  const traceComparison = compareTraces(
    baselineEvents,
    candidateEvents,
    baselineDuration,
    candidateDuration,
  );

  const evaluationComparison =
    baselineRecord && candidateRecord
      ? compareEvaluations(
          evaluateExecution(
            baselineRecord.execution.id,
            suite,
            baselineEvents,
            baselineDuration,
            undefined,
            {
              executionStatus: baselineRecord.execution.status,
              agentVersionId: baselineRecord.execution.agentVersionId,
              executionStartedAt: baselineRecord.execution.startedAt,
              executionCompletedAt: baselineRecord.execution.completedAt,
              configHash: baselineRecord.configHash,
              algorithmVersion: baselineRecord.algorithmVersion,
            },
          ),
          evaluateExecution(
            candidateRecord.execution.id,
            suite,
            candidateEvents,
            candidateDuration,
            undefined,
            {
              executionStatus: candidateRecord.execution.status,
              agentVersionId: candidateRecord.execution.agentVersionId,
              executionStartedAt: candidateRecord.execution.startedAt,
              executionCompletedAt: candidateRecord.execution.completedAt,
              configHash: candidateRecord.configHash,
              algorithmVersion: candidateRecord.algorithmVersion,
            },
          ),
        )
      : undefined;

  const passRateDelta = evaluationComparison?.passRateDeltaPercentagePoints ?? 0;
  const durationDelta = traceComparison.durationDeltaPercent;
  const hasRegression = (evaluationComparison?.regressed.length ?? 0) > 0;
  const durationIncreased = traceComparison.durationDeltaMs > 0;

  if (!baselineRecord || !candidateRecord || !evaluationComparison) {
    return (
      <div className="min-h-screen bg-background p-6">
        {loadError ? (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        ) : null}
        <div className="mx-auto max-w-3xl rounded-lg border p-6">
          <h1 className="text-xl font-semibold">Version comparison</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Generate at least two completed, failed or cancelled executions before comparing traces
            and evaluation outcomes.
          </p>
          <Button asChild className="mt-4">
            <Link href="/">Open execution explorer</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="min-h-screen min-w-0 bg-background">
        <div className="mx-auto min-w-0 max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
          <section>
            <p className="text-xs text-muted-foreground">QUALITY / REGRESSION ANALYSIS</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Compare executions</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Compare persisted local executions. Structural trace changes and evaluation outcomes
              are calculated from the underlying events.
            </p>
          </section>

          <Card className="gap-3 py-4">
            <CardHeader className="pb-0">
              <CardTitle className="text-sm">Evaluation suite</CardTitle>
              <p className="text-xs text-muted-foreground">
                Both runs are evaluated against the exact same immutable suite version.
              </p>
            </CardHeader>
            <CardContent>
              <Field className="sm:max-w-md">
                <FieldLabel htmlFor="comparison-suite">Suite</FieldLabel>
                <Select value={suiteKey} onValueChange={setSuiteKey}>
                  <SelectTrigger id="comparison-suite">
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
            </CardContent>
          </Card>

          <section className="grid min-w-0 gap-3 md:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Field>
                <FieldLabel htmlFor="baseline-version">Baseline execution</FieldLabel>
                <Select
                  value={baselineId}
                  onValueChange={(value) => {
                    if (value !== candidateId) setSelectedBaselineId(value);
                  }}
                >
                  <SelectTrigger id="baseline-version" className="w-full min-w-0">
                    <SelectValue>{executionOptionLabel(baselineRecord)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {eligibleRecords.map((record) => (
                      <SelectItem
                        key={record.execution.id}
                        value={record.execution.id}
                        disabled={record.execution.id === candidateId}
                      >
                        {executionOptionLabel(record)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <RunCard run={baseline} duration={baselineDuration} label="Baseline" />
            </div>
            <div className="min-w-0 space-y-2">
              <Field>
                <FieldLabel htmlFor="candidate-version">Candidate execution</FieldLabel>
                <Select
                  value={candidateId}
                  onValueChange={(value) => {
                    if (value !== baselineId) setSelectedCandidateId(value);
                  }}
                >
                  <SelectTrigger id="candidate-version" className="w-full min-w-0">
                    <SelectValue>{executionOptionLabel(candidateRecord)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {eligibleRecords.map((record) => (
                      <SelectItem
                        key={record.execution.id}
                        value={record.execution.id}
                        disabled={record.execution.id === baselineId}
                      >
                        {executionOptionLabel(record)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <RunCard run={candidate} duration={candidateDuration} label="Candidate" />
            </div>
          </section>

          <Card className={hasRegression ? 'border-amber-900/60' : 'border-emerald-900/50'}>
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
              {hasRegression ? (
                <ShieldAlert className="size-5 shrink-0 text-amber-400" />
              ) : (
                <ShieldCheck className="size-5 shrink-0 text-emerald-400" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {hasRegression
                    ? `${evaluationComparison.regressed.length} behavioural regression${evaluationComparison.regressed.length === 1 ? '' : 's'} detected`
                    : 'No evaluation regressions detected'}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Candidate pass rate{' '}
                  {passRateDelta > 0 ? 'improved' : passRateDelta < 0 ? 'declined' : 'is unchanged'}{' '}
                  by {Math.abs(passRateDelta).toFixed(1)} percentage points. Simulated elapsed time{' '}
                  {durationIncreased ? 'increased' : 'decreased or remained unchanged'} by{' '}
                  {durationDelta === null
                    ? 'an unmeasurable amount because the baseline duration is zero'
                    : `${Math.abs(durationDelta).toFixed(1)}%`}
                  . This is simulator-recorded logical time, not live provider latency.
                </p>
              </div>
              <Badge
                variant="outline"
                className={
                  hasRegression
                    ? 'w-fit border-amber-900/70 text-amber-400'
                    : 'w-fit border-emerald-900/70 text-emerald-400'
                }
              >
                {hasRegression ? 'Review required' : 'No regression'}
              </Badge>
            </CardContent>
          </Card>

          <section className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Pass rate delta"
              value={`${passRateDelta > 0 ? '+' : ''}${passRateDelta.toFixed(1)} pp`}
              detail={`${evaluationComparison.baselinePassed}/${evaluationComparison.assertionCount} → ${evaluationComparison.candidatePassed}/${evaluationComparison.assertionCount} passed`}
              icon={
                passRateDelta < 0 ? (
                  <ArrowDown className="size-4 text-red-400" />
                ) : passRateDelta > 0 ? (
                  <ArrowUp className="size-4 text-emerald-400" />
                ) : (
                  <Minus className="size-4 text-muted-foreground" />
                )
              }
            />
            <MetricCard
              label="Simulated duration delta"
              value={`${traceComparison.durationDeltaMs > 0 ? '+' : ''}${formatDuration(traceComparison.durationDeltaMs)}`}
              detail={
                durationDelta === null
                  ? 'Percentage unavailable (zero-duration baseline)'
                  : `${durationDelta > 0 ? '+' : ''}${durationDelta.toFixed(1)}% vs baseline simulated time`
              }
              icon={<Timer className="size-4 text-muted-foreground" />}
            />
            <MetricCard
              label="Trace events"
              value={`${traceComparison.baselineEventCount} → ${traceComparison.candidateEventCount}`}
              detail={`${traceComparison.candidateEventCount - traceComparison.baselineEventCount > 0 ? '+' : ''}${traceComparison.candidateEventCount - traceComparison.baselineEventCount} events`}
              icon={<GitCompareArrows className="size-4 text-muted-foreground" />}
            />
            <MetricCard
              label="Assertion changes"
              value={`${evaluationComparison.regressed.length} regressed`}
              detail={`${evaluationComparison.improved.length} improved · ${evaluationComparison.unchanged.length} unchanged`}
              icon={<ShieldCheck className="size-4 text-muted-foreground" />}
            />
          </section>

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b py-4">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Wrench className="size-4" /> Structural trace differences
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Shows changes in tool usage and recorded execution steps. Counts are compared
                directly; a difference is not automatically a regression.
              </p>
            </CardHeader>
            <CardContent className="space-y-5 py-4">
              <ChangeGroup
                title="Tool calls"
                changes={traceComparison.toolCallChanges}
                emptyLabel="Tool call counts are identical."
              />
              <Separator />
              <ChangeGroup
                title="Execution flow changes"
                changes={traceComparison.eventTypeChanges}
                emptyLabel="The recorded execution flow is identical."
                describeEvents
              />
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b py-4">
              <CardTitle className="text-sm">Assertion-level behavioural comparison</CardTitle>
              <p className="text-xs text-muted-foreground">
                Evidence is taken directly from each run's trace events.
              </p>
            </CardHeader>
            <CardContent className="space-y-3 py-4">
              {evaluationComparison.regressed.map((transition) => (
                <AssertionRow key={transition.index} transition={transition} />
              ))}
              {evaluationComparison.improved.map((transition) => (
                <AssertionRow key={transition.index} transition={transition} />
              ))}
              {evaluationComparison.unchanged.map((transition) => (
                <AssertionRow key={transition.index} transition={transition} />
              ))}
            </CardContent>
          </Card>

          <div className="rounded-lg border border-border bg-card/50 p-4">
            <p className="text-xs font-semibold">Interpretation boundary</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              These are persisted local simulation executions. Structural trace changes and
              evaluation outcomes are calculated from their recorded events. They are not
              measurements from a live provider or a statistical claim about production traffic.
            </p>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

function RunCard({
  run,
  duration,
  label,
}: {
  readonly run: {
    readonly agentName: string;
    readonly agentVersion: string;
    readonly agentVersionId: string;
    readonly configurationHash: string;
    readonly execution: {
      readonly id: string;
      readonly status: string;
      readonly startedAt: string;
    };
    readonly events: readonly TraceEvent[];
  };
  readonly duration: number;
  readonly label: string;
}) {
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="flex flex-row items-center justify-between pb-0">
        <CardTitle className="text-sm">{label}</CardTitle>
        <Badge variant={label === 'Baseline' ? 'secondary' : 'outline'}>
          {label === 'Baseline' ? 'Reference' : 'Under review'}
        </Badge>
      </CardHeader>
      <CardContent className="min-w-0">
        <p className="text-lg font-semibold">{run.agentName}</p>
        <p className="mt-1 break-words font-mono text-xs text-muted-foreground">
          Simulation algorithm v{run.agentVersion}
        </p>
        <p className="mt-1 break-all text-xs text-muted-foreground">
          Agent identity: <span className="font-mono">{run.agentVersionId}</span>
        </p>
        <Tooltip>
          <TooltipTrigger asChild>
            <p className="mt-3 w-fit max-w-full cursor-help truncate font-mono text-xs text-muted-foreground">
              {shortExecutionId(run.execution.id)}
            </p>
          </TooltipTrigger>
          <TooltipContent className="max-w-[min(90vw,36rem)] break-all font-mono">
            {run.execution.id}
          </TooltipContent>
        </Tooltip>
        <p className="mt-1 text-xs text-muted-foreground">
          {formatExecutionStatus(run.execution.status)} ·{' '}
          {formatExecutionDate(run.execution.startedAt)}
        </p>
        <p className="mt-2 break-all text-xs text-muted-foreground">
          Configuration {run.configurationHash}
        </p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{run.events.length} events</span>
          <span>{formatDuration(duration)} simulated elapsed</span>
          <span>{run.events.filter((event) => event.type === 'tool_call').length} tool calls</span>
        </div>
      </CardContent>
    </Card>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly icon: ReactNode;
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="flex flex-row items-center justify-between pb-0">
        <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
        {icon}
      </CardHeader>
      <CardContent>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}

function ChangeGroup({
  title,
  changes,
  emptyLabel,
  describeEvents = false,
}: {
  readonly title: string;
  readonly changes: readonly {
    readonly value: string;
    readonly baseline: number;
    readonly candidate: number;
    readonly delta: number;
  }[];
  readonly emptyLabel: string;
  readonly describeEvents?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-2 text-xs font-semibold">{title}</p>
      {changes.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div className="space-y-2">
          {changes.map((change) => {
            const eventInfo = describeEvents
              ? EVENT_PRESENTATION[change.value as TraceEvent['type']]
              : undefined;
            const toolInfo = !describeEvents
              ? TOOL_PRESENTATION[change.value as keyof typeof TOOL_PRESENTATION]
              : undefined;

            return (
              <div
                key={change.value}
                className="flex min-w-0 flex-col gap-2 rounded-md border border-border/70 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  {eventInfo ? (
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-medium">{eventInfo.label}</span>
                      <span className="hidden sm:inline-flex">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label={`About ${eventInfo.label}`}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <Info className="size-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-[min(90vw,28rem)]">
                            <p>{eventInfo.description}</p>
                            <p className="mt-1 font-mono text-[11px] opacity-75">{change.value}</p>
                          </TooltipContent>
                        </Tooltip>
                      </span>
                      <span className="sm:hidden">
                        <Popover>
                          <PopoverTrigger asChild>
                            <button
                              type="button"
                              aria-label={`About ${eventInfo.label}`}
                              className="text-muted-foreground"
                            >
                              <Info className="size-3.5" />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent align="start" className="max-w-[min(90vw,20rem)]">
                            <PopoverTitle>{eventInfo.label}</PopoverTitle>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {eventInfo.description}
                            </p>
                            <p className="mt-2 font-mono text-xs text-muted-foreground">
                              {change.value}
                            </p>
                          </PopoverContent>
                        </Popover>
                      </span>
                    </div>
                  ) : toolInfo ? (
                    <>
                      <div className="hidden flex-wrap gap-1.5 sm:flex">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Badge variant="outline" className="font-medium">
                              {toolInfo.label}
                            </Badge>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-[min(90vw,28rem)]">
                            <p>{toolInfo.description}</p>
                            <p className="mt-1 font-mono text-[11px] opacity-75">{change.value}</p>
                          </TooltipContent>
                        </Tooltip>
                      </div>
                      <div className="sm:hidden">
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                            >
                              Tool details
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent align="start" className="max-w-[min(90vw,20rem)]">
                            <PopoverTitle>{toolInfo.label}</PopoverTitle>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {toolInfo.description}
                            </p>
                            <p className="mt-2 break-all font-mono text-xs text-muted-foreground">
                              {change.value}
                            </p>
                          </PopoverContent>
                        </Popover>
                      </div>
                    </>
                  ) : (
                    <p className="break-all text-xs font-mono">{change.value}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="tabular-nums text-muted-foreground">
                    Baseline{' '}
                    <strong className="font-medium text-foreground">{change.baseline}</strong>
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    Candidate{' '}
                    <strong className="font-medium text-foreground">{change.candidate}</strong>
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      change.delta > 0
                        ? 'border-amber-900/70 text-amber-400'
                        : 'border-border text-muted-foreground'
                    }
                  >
                    {change.delta > 0 ? '+' : ''}
                    {change.delta}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AssertionRow({
  transition,
}: {
  readonly transition: ReturnType<typeof compareEvaluations>['regressed'][number];
}) {
  const regressed = transition.status === 'regressed';
  const improved = transition.status === 'improved';

  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-medium">{assertionLabel(transition.baseline.assertion)}</p>
        <Badge
          variant="outline"
          className={
            regressed
              ? 'w-fit border-red-900/70 text-red-400'
              : improved
                ? 'w-fit border-emerald-900/70 text-emerald-400'
                : 'w-fit'
          }
        >
          {regressed ? 'Regressed' : improved ? 'Improved' : 'Unchanged'}
        </Badge>
      </div>
      <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
        <EvidenceColumn
          label="Baseline"
          passed={transition.baseline.passed}
          actual={transition.baseline.actual}
        />
        <EvidenceColumn
          label="Candidate"
          passed={transition.candidate.passed}
          actual={transition.candidate.actual}
        />
      </div>
    </div>
  );
}

function EvidenceColumn({
  label,
  passed,
  actual,
}: {
  readonly label: string;
  readonly passed: boolean;
  readonly actual: string;
}) {
  const observedTools = parseToolEvidence(actual);

  return (
    <div className="min-w-0">
      <p className="mb-1 flex items-center gap-1.5 font-medium">
        {passed ? (
          <Check className="size-3.5 text-emerald-400" />
        ) : (
          <ShieldAlert className="size-3.5 text-red-400" />
        )}
        {label} · {passed ? 'Passed' : 'Failed'}
      </p>
      {observedTools.length > 0 ? (
        <>
          <div className="hidden flex-wrap gap-1.5 sm:flex">
            {observedTools.map((tool) => (
              <Tooltip key={tool}>
                <TooltipTrigger asChild>
                  <Badge variant="outline" className="font-medium">
                    {formatToolName(tool)}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent className="max-w-[min(90vw,28rem)]">
                  <p>{TOOL_PRESENTATION[tool as keyof typeof TOOL_PRESENTATION].description}</p>
                  <p className="mt-1 font-mono text-[11px] opacity-75">{tool}</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
          <div className="sm:hidden">
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" size="sm" variant="outline" className="h-7 text-xs">
                  {observedTools.length} {observedTools.length === 1 ? 'tool' : 'tools'} observed
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="max-w-[min(90vw,20rem)]">
                <PopoverTitle>Observed tools</PopoverTitle>
                <div className="mt-2 space-y-3">
                  {observedTools.map((tool) => (
                    <div key={tool} className="min-w-0">
                      <p className="text-sm font-medium">{formatToolName(tool)}</p>
                      <p className="text-xs text-muted-foreground">
                        {TOOL_PRESENTATION[tool as keyof typeof TOOL_PRESENTATION].description}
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
        <p className="break-words text-muted-foreground">{actual}</p>
      )}
    </div>
  );
}
