'use client';

import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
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
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { TooltipProvider } from '@/components/ui/tooltip';
import { formatDuration, getExecutionOptionLabel } from '@/features/comparisons/formatters';
import {
  AssertionRow,
  ChangeGroup,
  MetricCard,
  RunCard,
} from '@/features/comparisons/components/comparison-details';
import { useVersionComparison } from '@/features/comparisons/hooks/use-version-comparison';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';

export function VersionComparisonView() {
  const {
    suites,
    suite,
    suiteKey,
    setSuiteKey,
    eligibleRecords,
    baselineId,
    candidateId,
    baselineRecord,
    candidateRecord,
    setSelectedBaselineId,
    setSelectedCandidateId,
    comparison,
    hydrated,
    loadError,
  } = useVersionComparison();

  useEffect(() => {
    if (loadError) toast.error(loadError);
  }, [loadError]);

  if ((!hydrated && !loadError) || (!comparison && !loadError && eligibleRecords.length >= 2)) {
    return (
      <div className="mx-auto w-full max-w-screen-2xl space-y-4 p-4 sm:p-6 lg:p-8">
        <h1 className="text-2xl font-semibold">Version comparison</h1>
        <div className="space-y-4" aria-label="Loading comparison">
          <Skeleton className="h-24 w-full" />
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (
    loadError ||
    eligibleRecords.length < 2 ||
    !comparison ||
    !suite ||
    !baselineRecord ||
    !candidateRecord
  ) {
    const insufficientRuns = eligibleRecords.length < 2;

    return (
      <div className="mx-auto w-full max-w-screen-2xl space-y-4 p-4 sm:p-6 lg:p-8">
        <h1 className="text-2xl font-semibold">Version comparison</h1>
        <div className="rounded-lg border bg-card p-6">
          <h2 className="text-sm font-semibold">
            {loadError
              ? 'Comparison data unavailable'
              : insufficientRuns
                ? eligibleRecords.length === 0
                  ? 'No eligible executions yet'
                  : 'A second execution is required'
                : 'Comparison unavailable'}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {loadError
              ? 'Comparison data could not be loaded. Check the workspace and try again.'
              : insufficientRuns
                ? eligibleRecords.length === 0
                  ? 'Run and complete at least two simulations before comparing executions.'
                  : 'One eligible execution is available. Run and complete another simulation to compare them.'
                : 'The selected executions or evaluation suite could not be resolved.'}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/">Open execution explorer</Link>
        </Button>
      </div>
    );
  }

  const {
    baseline,
    candidate,
    baselineDuration,
    candidateDuration,
    traceComparison,
    evaluationComparison,
    passRateDelta,
    durationDeltaPercent,
    hasRegression,
    durationIncreased,
  } = comparison;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="min-w-0 bg-background">
        <div className="mx-auto min-w-0 max-w-screen-2xl space-y-6 p-4 sm:p-6 lg:p-8">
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
                <Select
                  value={suiteKey || (suites[0] ? `${suites[0].id}:v${suites[0].version}` : '')}
                  onValueChange={setSuiteKey}
                >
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
                    <SelectValue>{getExecutionOptionLabel(baselineRecord)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {eligibleRecords.map((record) => (
                      <SelectItem
                        key={record.execution.id}
                        value={record.execution.id}
                        disabled={record.execution.id === candidateId}
                      >
                        {getExecutionOptionLabel(record)}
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
                    <SelectValue>{getExecutionOptionLabel(candidateRecord)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {eligibleRecords.map((record) => (
                      <SelectItem
                        key={record.execution.id}
                        value={record.execution.id}
                        disabled={record.execution.id === baselineId}
                      >
                        {getExecutionOptionLabel(record)}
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
                  {durationDeltaPercent === null
                    ? 'an unmeasurable amount because the baseline duration is zero'
                    : `${Math.abs(durationDeltaPercent).toFixed(1)}%`}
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
                durationDeltaPercent === null
                  ? 'Percentage unavailable (zero-duration baseline)'
                  : `${durationDeltaPercent > 0 ? '+' : ''}${durationDeltaPercent.toFixed(1)}% vs baseline simulated time`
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
