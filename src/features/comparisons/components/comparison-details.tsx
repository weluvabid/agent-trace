import type { ReactNode } from 'react';
import { Check, Info, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CopyButton } from '@/components/copy-button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { compareEvaluations } from '@/comparison/compare';
import type { EvaluationSuite, TraceEvent } from '@/domain/model';
import { formatDuration, formatExecutionDate } from '@/features/comparisons/formatters';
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
  const receiptRows = [
    ['Agent', run.agentName],
    ['Agent identity', run.agentVersionId],
    ['Execution', run.execution.id],
    ['Status', formatExecutionStatus(run.execution.status)],
    ['Started', formatExecutionDate(run.execution.startedAt)],
    ['Configuration', run.configurationHash],
    ['Algorithm', `v${run.agentVersion}`],
    ['Duration', `${formatDuration(duration)} simulated elapsed`],
    ['Events', String(run.events.length)],
    ['Tool calls', String(run.events.filter((event) => event.type === 'tool_call').length)],
  ] as const;

  return (
    <Card className="gap-3 py-4">
      <CardHeader className="flex flex-row items-center justify-between pb-0">
        <CardTitle className="text-base">{label}</CardTitle>
        <Badge variant={label === 'Baseline' ? 'secondary' : 'outline'}>
          {label === 'Baseline' ? 'Reference' : 'Under review'}
        </Badge>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          {receiptRows.map(([name, value]) => (
            <div
              key={name}
              className="grid min-w-0 grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(8rem,0.7fr)_minmax(0,1.3fr)] sm:items-center sm:gap-4"
            >
              <dt className="text-sm text-muted-foreground">{name}</dt>
              <dd className="flex min-w-0 items-center gap-1 text-sm font-medium" title={value}>
                <span
                  className={
                    name === 'Execution' || name === 'Agent identity' || name === 'Configuration'
                      ? 'min-w-0 truncate font-mono'
                      : 'min-w-0 truncate'
                  }
                >
                  {value}
                </span>
                {name === 'Execution' || name === 'Agent identity' || name === 'Configuration' ? (
                  <CopyButton value={value} label={name} />
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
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
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            aria-label={`About ${eventInfo.label}`}
                            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Info className="size-4" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent
                          align="start"
                          sideOffset={6}
                          className="w-[min(90vw,28rem)] max-w-[calc(100vw-2rem)] text-sm"
                        >
                          <p>{eventInfo.description}</p>
                          <p className="mt-1 font-mono text-xs text-muted-foreground">
                            {change.value}
                          </p>
                        </PopoverContent>
                      </Popover>
                    </div>
                  ) : toolInfo ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge variant="outline" className="font-medium">
                            {toolInfo.label}
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-[min(90vw,28rem)]">
                          <p>{toolInfo.description}</p>
                          <p className="mt-1 font-mono text-xs opacity-75">{change.value}</p>
                        </TooltipContent>
                      </Tooltip>
                    </div>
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
          <div className="flex flex-wrap gap-1.5">
            {observedTools.map((tool) => (
              <Tooltip key={tool}>
                <TooltipTrigger asChild>
                  <Badge variant="outline" className="font-medium">
                    {formatToolName(tool)}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent className="max-w-[min(90vw,28rem)]">
                  <p>{TOOL_PRESENTATION[tool as keyof typeof TOOL_PRESENTATION].description}</p>
                  <p className="mt-1 font-mono text-xs opacity-75">{tool}</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </>
      ) : (
        <p className="break-words text-muted-foreground">{actual}</p>
      )}
    </div>
  );
}
