import type { ReactNode } from 'react';
import { Check, Info, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { compareEvaluations } from '@/comparison/compare';
import type { EvaluationSuite, TraceEvent } from '@/domain/model';
import {
  formatDuration,
  formatExecutionDate,
  shortExecutionId,
} from '@/features/comparisons/formatters';
import {
  EVENT_PRESENTATION,
  TOOL_PRESENTATION,
  formatExecutionStatus,
  formatToolName,
  formatTraceEventType,
  parseToolEvidence,
} from '@/lib/observability-labels';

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

export function RunCard({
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

export function MetricCard({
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

export function ChangeGroup({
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

export function AssertionRow({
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
