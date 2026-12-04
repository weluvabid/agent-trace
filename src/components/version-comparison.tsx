'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GitCompareArrows,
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
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { compareEvaluations, compareTraces } from '@/comparison/compare';
import { indexedDbExecutionRepository } from '@/persistence/repository';
import type { SimulationRecord } from '@/runtime/contracts';
import type { EvaluationSuite, Execution, TraceEvent } from '@/domain/model';
import { initialEvaluationSuites } from '@/evaluation/suites';
import { evaluateExecution } from '@/evaluation/evaluate';
import { listWorkspaceRecords } from '@/persistence/workspace';

function durationMs(startedAt: string, completedAt?: string): number {
  if (!completedAt) {
    return 0;
  }

  return Math.max(0, Date.parse(completedAt) - Date.parse(startedAt));
}

function formatDuration(value: number): string {
  return value < 1_000 ? `${value} ms` : `${(value / 1_000).toFixed(2)} s`;
}

function assertionLabel(assertion: EvaluationSuite['assertions'][number]): string {
  switch (assertion.type) {
    case 'required_tool':
      return `Required tool: ${assertion.tool}`;
    case 'forbidden_tool':
      return `Forbidden tool: ${assertion.tool}`;
    case 'required_event':
      return `Required event: ${assertion.event}`;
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
  const [records, setRecords] = useState<SimulationRecord[]>([]);
  const [baselineId, setBaselineId] = useState('');
  const [candidateId, setCandidateId] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      indexedDbExecutionRepository.list(),
      listWorkspaceRecords<{ id: string; suite: EvaluationSuite }>('evaluationSuites'),
    ])
      .then(([items, storedSuites]) => {
        if (cancelled) return;

        setRecords(items);
        const eligible = items.filter(
          (item) =>
            ['completed', 'failed', 'cancelled'].includes(item.execution.status) &&
            Boolean(item.execution.completedAt),
        );

        if (eligible[0]) setBaselineId(eligible[0].execution.id);

        if (eligible[1]) setCandidateId(eligible[1].execution.id);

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
          setLoadError(
            cause instanceof Error ? cause.message : 'Unable to load persisted executions.',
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
  const baselineRecord = records.find((item) => item.execution.id === baselineId);
  const candidateRecord = records.find((item) => item.execution.id === candidateId);
  const emptyRun: {
    readonly agentName: string;
    readonly agentVersion: string;
    readonly configurationHash: string;
    readonly execution: Execution;
    readonly events: readonly TraceEvent[];
  } = {
    agentName: 'No execution selected',
    agentVersion: '—',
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
          agentName: 'Local simulated agent',
          agentVersion: '1.0.0',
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

  const traceComparison = useMemo(
    () => compareTraces(baseline.events, candidate.events, baselineDuration, candidateDuration),
    [baseline.events, candidate.events, baselineDuration, candidateDuration],
  );

  const evaluationComparison = useMemo(() => {
    if (!baselineRecord || !candidateRecord) return undefined;

    const baselineResult = evaluateExecution(
      baseline.execution.id,
      suite,
      baseline.events,
      baselineDuration,
      undefined,
      {
        executionStatus: baseline.execution.status,
        agentVersionId: baseline.execution.agentVersionId,
        executionStartedAt: baseline.execution.startedAt,
        executionCompletedAt: baseline.execution.completedAt,
        configHash: baselineRecord.configHash,
        algorithmVersion: baselineRecord?.algorithmVersion,
      },
    );
    const candidateResult = evaluateExecution(
      candidate.execution.id,
      suite,
      candidate.events,
      candidateDuration,
      undefined,
      {
        executionStatus: candidate.execution.status,
        agentVersionId: candidate.execution.agentVersionId,
        executionStartedAt: candidate.execution.startedAt,
        executionCompletedAt: candidate.execution.completedAt,
        configHash: candidateRecord.configHash,
        algorithmVersion: candidateRecord?.algorithmVersion,
      },
    );

    return compareEvaluations(baselineResult, candidateResult);
  }, [
    baseline,
    baselineDuration,
    baselineRecord,
    candidate,
    candidateDuration,
    candidateRecord,
    suite,
  ]);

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
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
        <section>
          <p className="text-xs text-muted-foreground">QUALITY / REGRESSION ANALYSIS</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Compare executions</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Compare persisted local executions. Structural trace changes and evaluation outcomes are
            calculated from the underlying events.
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

        <section className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            <Field>
              <FieldLabel htmlFor="baseline-version">Baseline execution</FieldLabel>
              <Select value={baselineId} onValueChange={setBaselineId}>
                <SelectTrigger id="baseline-version">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {eligibleRecords.map((record) => (
                    <SelectItem key={record.execution.id} value={record.execution.id}>
                      {record.execution.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <RunCard run={baseline} duration={baselineDuration} label="Baseline" />
          </div>
          <div className="space-y-2">
            <Field>
              <FieldLabel htmlFor="candidate-version">Candidate execution</FieldLabel>
              <Select value={candidateId} onValueChange={setCandidateId}>
                <SelectTrigger id="candidate-version">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {eligibleRecords.map((record) => (
                    <SelectItem key={record.execution.id} value={record.execution.id}>
                      {record.execution.id}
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
            <div className="flex-1">
              <p className="text-sm font-semibold">
                {hasRegression
                  ? `${evaluationComparison.regressed.length} behavioural regression${evaluationComparison.regressed.length === 1 ? '' : 's'} detected`
                  : 'No evaluation regressions detected'}
              </p>
              <p className="text-xs text-muted-foreground">
                Candidate pass rate{' '}
                {passRateDelta > 0 ? 'improved' : passRateDelta < 0 ? 'declined' : 'is unchanged'}{' '}
                by {Math.abs(passRateDelta).toFixed(1)} percentage points. Duration{' '}
                {durationIncreased ? 'increased' : 'decreased or remained unchanged'} by{' '}
                {durationDelta === null
                  ? 'not measurable against a zero-duration baseline'
                  : `${Math.abs(durationDelta).toFixed(1)}%`}
                .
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

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
            label="Duration delta"
            value={`${traceComparison.durationDeltaMs > 0 ? '+' : ''}${formatDuration(traceComparison.durationDeltaMs)}`}
            detail={
              durationDelta === null
                ? 'Percentage unavailable'
                : `${durationDelta > 0 ? '+' : ''}${durationDelta.toFixed(1)}%`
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
              Counts are compared as multisets, so repeated tool calls are not hidden.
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
              title="Event types"
              changes={traceComparison.eventTypeChanges}
              emptyLabel="Event type counts are identical."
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
            These are persisted local simulation executions. Structural trace changes and evaluation
            outcomes are calculated from their recorded events. They are not measurements from a
            live provider or a statistical claim about production traffic.
          </p>
        </div>
      </div>
    </div>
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
    readonly configurationHash: string;
    readonly execution: { readonly id: string };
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
      <CardContent>
        <p className="text-lg font-semibold">{run.agentName}</p>
        <p className="mt-1 font-mono text-xs text-muted-foreground">
          v{run.agentVersion} · {run.configurationHash}
        </p>
        <p className="mt-3 break-all font-mono text-xs text-muted-foreground">{run.execution.id}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{run.events.length} events</span>
          <span>{formatDuration(duration)}</span>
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
}: {
  readonly title: string;
  readonly changes: readonly {
    readonly value: string;
    readonly baseline: number;
    readonly candidate: number;
    readonly delta: number;
  }[];
  readonly emptyLabel: string;
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold">{title}</p>
      {changes.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div className="space-y-2">
          {changes.map((change) => (
            <div
              key={change.value}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-3 text-xs"
            >
              <span className="break-all font-mono">{change.value}</span>
              <span className="tabular-nums text-muted-foreground">{change.baseline}</span>
              <span className="tabular-nums">{change.candidate}</span>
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
          ))}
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
      <p className="break-words text-muted-foreground">{actual}</p>
    </div>
  );
}
