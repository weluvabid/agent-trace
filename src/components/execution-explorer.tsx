'use client';

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDownUp,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Command,
  GitCompareArrows,
  Search,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { demoScenarios } from '@/demo/scenarios';

type StatusFilter = 'all' | 'completed' | 'waiting_approval';

function durationMs(startedAt: string, completedAt?: string): number | undefined {
  if (!completedAt) {
    return undefined;
  }

  const duration = Date.parse(completedAt) - Date.parse(startedAt);

  return Number.isFinite(duration) && duration >= 0 ? duration : undefined;
}

function formatDuration(duration: number | undefined): string {
  if (duration === undefined) {
    return 'In progress';
  }

  return duration < 1_000 ? `${duration}ms` : `${(duration / 1_000).toFixed(2)}s`;
}

function statusLabel(status: string): string {
  return status.replaceAll('_', ' ');
}

function outcomeLabel(events: (typeof demoScenarios)[number]['events']): string {
  const lastOutput = [...events].reverse().find((event) => event.type === 'output');

  if (lastOutput) {
    return 'Output recorded';
  }

  if (events.some((event) => event.type === 'approval_requested')) {
    return 'Approval pending';
  }

  if (events.some((event) => event.type === 'error')) {
    return 'Recovered after error';
  }

  return 'No output';
}

const executions = demoScenarios.map((scenario) => ({
  ...scenario,
  duration: durationMs(scenario.execution.startedAt, scenario.execution.completedAt),
  tools: scenario.events.filter((event) => event.type === 'tool_call').length,
  searchText: [
    scenario.execution.id,
    scenario.title,
    scenario.description,
    scenario.execution.agentVersionId,
    ...scenario.events.map((event) => event.type),
    ...scenario.events.map((event) =>
      typeof event.payload === 'object' && event.payload !== null && 'tool' in event.payload
        ? String(event.payload.tool)
        : '',
    ),
  ]
    .join(' ')
    .toLowerCase(),
}));

export function ExecutionExplorer() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [newestFirst, setNewestFirst] = useState(true);

  const filteredExecutions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return executions
      .filter((execution) => status === 'all' || execution.execution.status === status)
      .filter(
        (execution) =>
          normalizedQuery.length === 0 || execution.searchText.includes(normalizedQuery),
      )
      .sort((left, right) => {
        const leftTime = Date.parse(left.execution.startedAt);
        const rightTime = Date.parse(right.execution.startedAt);
        const timeOrder =
          leftTime - rightTime || left.execution.id.localeCompare(right.execution.id);

        return newestFirst ? -timeOrder : timeOrder;
      });
  }, [newestFirst, query, status]);

  const completedCount = executions.filter(
    (execution) => execution.execution.status === 'completed',
  ).length;
  const failedCount = executions.filter(
    (execution) => execution.execution.status === 'failed',
  ).length;
  const knownDurations = executions
    .map((execution) => execution.duration)
    .filter((duration): duration is number => duration !== undefined)
    .sort((left, right) => left - right);
  const middle = Math.floor(knownDurations.length / 2);
  const medianDuration =
    knownDurations.length === 0
      ? undefined
      : knownDurations.length % 2 === 0
        ? (knownDurations[middle - 1] + knownDurations[middle]) / 2
        : knownDurations[middle];

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 border-r bg-card lg:flex lg:flex-col">
        <div className="flex h-16 items-center gap-3 px-5">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Activity className="size-4" />
          </div>
          <span className="text-base font-semibold tracking-tight">AgentTrace</span>
          <Badge variant="secondary" className="ml-auto text-[10px]">
            BETA
          </Badge>
        </div>
        <Separator />
        <div className="px-3 py-5">
          <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workspace
          </p>
          <nav className="space-y-1">
            <Button asChild variant="secondary" className="w-full justify-start gap-3">
              <Link href="/">
                <Activity className="size-4" /> Executions
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="w-full justify-start gap-3 text-muted-foreground"
            >
              <Link href="/evaluations">
                <ShieldCheck className="size-4" /> Evaluations
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="w-full justify-start gap-3 text-muted-foreground"
            >
              <Link href="/compare">
                <GitCompareArrows className="size-4" /> Comparisons
              </Link>
            </Button>
          </nav>
        </div>
        <Separator />
        <div className="px-3 py-5">
          <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Manage
          </p>
          <div className="flex items-center gap-3 px-2 py-2 text-sm text-muted-foreground">
            <Bot className="size-4" /> Agents
            <Badge variant="outline" className="ml-auto text-[10px]">
              Soon
            </Badge>
          </div>
        </div>
        <div className="mt-auto p-4">
          <div className="rounded-lg border bg-background p-3">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="size-2 rounded-full bg-emerald-500" /> Demo environment
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Deterministic simulated data</p>
          </div>
          <p className="mt-3 px-1 text-[11px] text-muted-foreground">AgentTrace 0.1.0</p>
        </div>
      </aside>

      <main className="lg:pl-60">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Workspace</span>
            <span>/</span>
            <span>Executions</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="hidden gap-1.5 sm:inline-flex">
              <span className="size-1.5 rounded-full bg-emerald-500" /> Simulator online
            </Badge>
            <Badge variant="outline" className="gap-2">
              <Command className="size-3.5" /> Demo workspace
            </Badge>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 lg:p-8">
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <span>OBSERVABILITY</span>
                <span>/</span>
                <span>EXECUTION LOG</span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Executions</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect agent runs, trace tool activity, and investigate failures.
              </p>
            </div>
            <Button asChild className="gap-2">
              <Link href="/scenarios">
                <Workflow className="size-4" /> Run demo scenario
              </Link>
            </Button>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="Demo executions"
              value={String(executions.length)}
              detail="Reproducible fixtures"
              icon={<Activity className="size-4 text-muted-foreground" />}
            />
            <MetricCard
              title="Completed"
              value={`${completedCount}/${executions.length}`}
              detail="Terminal successful runs"
              icon={<CheckCircle2 className="size-4 text-muted-foreground" />}
            />
            <MetricCard
              title="Failed runs"
              value={String(failedCount)}
              detail="Across available fixtures"
              icon={<CircleAlert className="size-4 text-muted-foreground" />}
            />
            <MetricCard
              title="Median duration"
              value={formatDuration(medianDuration)}
              detail="Completed runs only"
              icon={<Clock3 className="size-4 text-muted-foreground" />}
            />
          </section>

          <section className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold">Execution explorer</h2>
                <p className="text-xs text-muted-foreground">
                  Search and filter the deterministic demo dataset.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 sm:w-64">
                  <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    aria-label="Search executions"
                    placeholder="Search ID, agent, tool, event..."
                    className="pl-9"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={newestFirst ? 'Sort oldest first' : 'Sort newest first'}
                  onClick={() => setNewestFirst((current) => !current)}
                >
                  <ArrowDownUp className="size-4" />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2" aria-label="Filter executions by status">
              {(
                [
                  ['all', 'All'],
                  ['completed', 'Completed'],
                  ['waiting_approval', 'Waiting approval'],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  size="sm"
                  variant={status === value ? 'secondary' : 'outline'}
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                >
                  {label}
                </Button>
              ))}
            </div>

            <Card className="gap-0 overflow-hidden py-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-40">Execution</TableHead>
                      <TableHead className="min-w-48">Scenario / agent version</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead className="hidden md:table-cell">Activity</TableHead>
                      <TableHead className="hidden lg:table-cell">Started</TableHead>
                      <TableHead className="text-right">Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredExecutions.map((execution) => (
                      <TableRow key={execution.execution.id}>
                        <TableCell>
                          <Link
                            href={`/executions/${execution.execution.id}`}
                            className="font-mono text-xs text-foreground hover:underline"
                          >
                            {execution.execution.id}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{execution.title}</div>
                          <div className="text-xs text-muted-foreground">
                            {execution.execution.agentVersionId}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              execution.execution.status === 'completed'
                                ? 'border-emerald-900/70 bg-emerald-950/40 text-emerald-400'
                                : execution.execution.status === 'failed'
                                  ? 'border-red-900/70 bg-red-950/40 text-red-400'
                                  : 'border-amber-900/70 bg-amber-950/40 text-amber-400'
                            }
                          >
                            {statusLabel(execution.execution.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {formatDuration(execution.duration)}
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                          {execution.tools} tools · {execution.events.length} events
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                          {new Date(execution.execution.startedAt).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {outcomeLabel(execution.events)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {filteredExecutions.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="h-28 text-center text-sm text-muted-foreground"
                        >
                          No executions match this search. Try a different query or status filter.
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-col gap-2 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Showing {filteredExecutions.length} of {executions.length} simulated executions
                </span>
                <Button variant="ghost" size="sm" asChild className="w-fit gap-1">
                  <Link href="/scenarios">
                    Browse scenarios <ArrowUpRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
            </Card>
          </section>
          <p className="text-center text-[11px] text-muted-foreground">
            Sample data is simulated. No external model provider is connected.
          </p>
        </div>
      </main>
    </div>
  );
}

function MetricCard({
  title,
  value,
  detail,
  icon,
}: {
  readonly title: string;
  readonly value: string;
  readonly detail: string;
  readonly icon: ReactNode;
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="flex flex-row items-center justify-between pb-0">
        <CardTitle className="text-xs font-medium text-muted-foreground">{title}</CardTitle>
        {icon}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}
