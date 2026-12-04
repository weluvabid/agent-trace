'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDownUp,
  Bot,
  GitCompareArrows,
  Search,
  ShieldCheck,
  Workflow,
  Play,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { indexedDbExecutionRepository } from '@/persistence/repository';
import { DEFAULT_SIMULATION_CONFIG } from '@/runtime/contracts';
import type { RuntimeMessage, SimulationRecord } from '@/runtime/contracts';
import { SimulationWorkerClient } from '@/runtime/worker-client';
import { analysePopulation, wilsonInterval } from '@/runtime/statistics';

type StatusFilter = 'all' | 'completed' | 'failed' | 'waiting_approval' | 'running';

function durationLabel(record: SimulationRecord): string {
  if (!record.execution.completedAt) {
    return record.execution.status === 'waiting_approval' ? 'Awaiting approval' : 'In progress';
  }

  const duration =
    Date.parse(record.execution.completedAt) - Date.parse(record.execution.startedAt);

  return duration < 1000 ? `${duration}ms` : `${(duration / 1000).toFixed(2)}s`;
}

function outcomeLabel(record: SimulationRecord): string {
  if (record.execution.status === 'waiting_approval') return 'Approval required';

  if (record.execution.status === 'failed') return 'Execution failed';

  if (record.events.some((event) => event.type === 'error')) return 'Recovered after tool error';

  if (record.events.some((event) => event.type === 'output')) return 'Output produced';

  return 'No output';
}

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'completed') return 'default';

  if (status === 'failed') return 'destructive';

  if (status === 'waiting_approval') return 'outline';

  return 'secondary';
}

export function ExecutionExplorer() {
  const [records, setRecords] = useState<SimulationRecord[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const [busy, setBusy] = useState(false);
  const [executionCount, setExecutionCount] = useState(5);
  const [inputText, setInputText] = useState(
    'Research the refund policy and summarise the relevant evidence.',
  );
  const [seed, setSeed] = useState(48291);
  const [failureProbability, setFailureProbability] = useState(8);
  const [approvalProbability, setApprovalProbability] = useState(10);
  const [maxRetries, setMaxRetries] = useState(2);
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [activeExecutionId, setActiveExecutionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const workerRef = useRef<SimulationWorkerClient | null>(null);
  const bootstrapStarted = useRef(false);
  const activeExecutionRef = useRef<string | null>(null);
  const settingsRef = useRef({
    failureProbability,
    approvalProbability,
    maxRetries,
    seed,
    inputText,
  });

  useEffect(() => {
    settingsRef.current = { failureProbability, approvalProbability, maxRetries, seed, inputText };
  }, [approvalProbability, failureProbability, inputText, maxRetries, seed]);

  const refresh = useCallback(async (): Promise<SimulationRecord[]> => {
    const next = await indexedDbExecutionRepository.list();

    setRecords(next);

    return next;
  }, []);

  const startSimulation = useCallback((count: number) => {
    const worker = workerRef.current;

    if (!worker) return;

    setBusy(true);
    setError(null);
    setProgress({ completed: 0, total: count });
    worker.send({
      type: 'simulation.start',
      requestId: crypto.randomUUID(),
      input: settingsRef.current.inputText,
      config: {
        ...DEFAULT_SIMULATION_CONFIG,
        seed: settingsRef.current.seed,
        executionCount: count,
        behaviour: {
          ...DEFAULT_SIMULATION_CONFIG.behaviour,
          toolFailureProbability: settingsRef.current.failureProbability / 100,
          approvalProbability: settingsRef.current.approvalProbability / 100,
          retryPolicy: {
            ...DEFAULT_SIMULATION_CONFIG.behaviour.retryPolicy,
            maxRetries: settingsRef.current.maxRetries,
          },
        },
      },
    });
  }, []);

  useEffect(() => {
    const worker = new SimulationWorkerClient();

    workerRef.current = worker;
    const channel = new BroadcastChannel('agenttrace-workspace');

    channel.addEventListener('message', () => {
      refresh().catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Unable to refresh local workspace.');
      });
    });
    const unsubscribe = worker.subscribe((message: RuntimeMessage) => {
      if (message.type === 'execution.updated') {
        setRecords((current) => [
          message.record,
          ...current.filter((item) => item.execution.id !== message.record.execution.id),
        ]);

        if (message.record.execution.status === 'running') {
          activeExecutionRef.current = message.record.execution.id;
          setActiveExecutionId(message.record.execution.id);
        } else if (activeExecutionRef.current === message.record.execution.id) {
          activeExecutionRef.current = null;
          setActiveExecutionId(null);
        }
      } else if (message.type === 'simulation.progress') {
        setProgress({ completed: message.completed, total: message.total });
      } else if (message.type === 'command.accepted') {
        setBusy(false);
        refresh().catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : 'Unable to refresh local workspace.');
        });
      } else if (message.type === 'command.error' || message.type === 'runtime.error') {
        setBusy(false);
        setError(message.message);
      }
    });

    const initializeWorkspace = async (): Promise<void> => {
      try {
        const initial = await indexedDbExecutionRepository.list();

        if (initial.length === 0 && !bootstrapStarted.current) {
          bootstrapStarted.current = true;
          startSimulation(3);
        }

        setRecords(initial);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unable to load local workspace.');
      }
    };

    initializeWorkspace().catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'Unable to initialize local workspace.');
    });

    return () => {
      unsubscribe();
      channel.close();
      worker.dispose();
      workerRef.current = null;
    };
  }, [refresh, startSimulation]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();

    return records
      .filter(({ execution }) => status === 'all' || execution.status === status)
      .filter((record) => {
        if (!needle) return true;

        const searchable = [
          record.execution.id,
          record.execution.agentVersionId,
          ...record.events.map((event) => event.type),
          ...record.events.map((event) => JSON.stringify(event.payload)),
        ]
          .join(' ')
          .toLowerCase();

        return searchable.includes(needle);
      })
      .sort((left, right) => {
        const delta = Date.parse(left.execution.startedAt) - Date.parse(right.execution.startedAt);

        return newestFirst ? -delta : delta;
      });
  }, [newestFirst, query, records, status]);

  const cancelSimulation = () => {
    const executionId = activeExecutionRef.current;

    if (!executionId || !workerRef.current) return;

    workerRef.current.send({
      type: 'simulation.cancel',
      requestId: crypto.randomUUID(),
      executionId,
    });
  };

  const statistics = analysePopulation(records);
  const [completionLower, completionUpper] = wilsonInterval(
    statistics.completed,
    statistics.sampleSize,
  );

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
            <Button
              asChild
              variant="ghost"
              className="w-full justify-start gap-3 text-muted-foreground"
            >
              <Link href="/scenarios">
                <Workflow className="size-4" /> Scenarios
              </Link>
            </Button>
          </nav>
        </div>
        <Separator />
        <div className="px-3 py-5 text-sm text-muted-foreground">
          <Bot className="mr-2 inline size-4" /> Local agent runtime
        </div>
        <div className="mt-auto p-4">
          <div className="rounded-lg border bg-background p-3">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="size-2 rounded-full bg-emerald-500" /> Browser worker online
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Persisted in this browser</p>
          </div>
          <p className="mt-3 px-1 text-[11px] text-muted-foreground">AgentTrace 0.2.0</p>
        </div>
      </aside>

      <main className="lg:pl-60">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <div className="text-sm text-muted-foreground">
            Workspace <span className="px-1">/</span> Executions
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">Local simulation</Badge>
            <Badge variant="secondary">IndexedDB</Badge>
          </div>
        </header>
        <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6">
          <section className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-widest text-muted-foreground">
                Observability / Execution log
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">Executions</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect generated agent runs, tool activity and failures.
              </p>
            </div>
            <div className="flex gap-2">
              {busy && activeExecutionId ? (
                <Button variant="outline" onClick={cancelSimulation}>
                  Cancel current
                </Button>
              ) : null}
              <Button
                onClick={() => startSimulation(executionCount)}
                disabled={busy || !inputText.trim()}
              >
                <Play className="mr-2 size-4" /> Run {executionCount} simulations
              </Button>
            </div>
          </section>

          <Card className="py-4">
            <CardContent className="space-y-4">
              <label htmlFor="agent-task" className="block space-y-2 text-xs">
                <span className="font-medium">Agent task</span>
                <Input
                  id="agent-task"
                  value={inputText}
                  onChange={(event) => setInputText(event.target.value)}
                  maxLength={12000}
                  placeholder="Describe the task for the simulated agent"
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <label className="space-y-2 text-xs">
                  <span className="flex justify-between">
                    <span className="font-medium">Executions</span>
                    <span className="font-mono">{executionCount}</span>
                  </span>
                  <input
                    aria-label="Execution count"
                    className="w-full accent-primary"
                    type="range"
                    min="1"
                    max="100"
                    step="1"
                    value={executionCount}
                    onChange={(event) => setExecutionCount(Number(event.target.value))}
                  />
                </label>
                <label className="space-y-2 text-xs">
                  <span className="flex justify-between">
                    <span className="font-medium">Tool failure probability</span>
                    <span className="font-mono">{failureProbability}%</span>
                  </span>
                  <input
                    aria-label="Tool failure probability"
                    className="w-full accent-primary"
                    type="range"
                    min="0"
                    max="50"
                    step="1"
                    value={failureProbability}
                    onChange={(event) => setFailureProbability(Number(event.target.value))}
                  />
                </label>
                <label className="space-y-2 text-xs">
                  <span className="flex justify-between">
                    <span className="font-medium">Approval probability</span>
                    <span className="font-mono">{approvalProbability}%</span>
                  </span>
                  <input
                    aria-label="Approval probability"
                    className="w-full accent-primary"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={approvalProbability}
                    onChange={(event) => setApprovalProbability(Number(event.target.value))}
                  />
                </label>
                <label className="space-y-2 text-xs">
                  <span className="flex justify-between">
                    <span className="font-medium">Maximum retries</span>
                    <span className="font-mono">{maxRetries}</span>
                  </span>
                  <input
                    aria-label="Maximum retries"
                    className="w-full accent-primary"
                    type="range"
                    min="0"
                    max="5"
                    step="1"
                    value={maxRetries}
                    onChange={(event) => setMaxRetries(Number(event.target.value))}
                  />
                </label>
                <label className="space-y-2 text-xs">
                  <span className="font-medium">Reproducibility seed</span>
                  <input
                    aria-label="Reproducibility seed"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-sm"
                    type="number"
                    min="0"
                    max="4294967295"
                    step="1"
                    value={seed}
                    onChange={(event) =>
                      setSeed(Math.min(4294967295, Math.max(0, Number(event.target.value) || 0)))
                    }
                  />
                </label>
              </div>
            </CardContent>
          </Card>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Executions', String(statistics.sampleSize), 'Persisted local runs'],
              [
                'Completed',
                `${statistics.completed}/${statistics.sampleSize}`,
                'Successful terminal runs',
              ],
              ['Failed', String(statistics.failed), 'Runs ending in failure'],
              [
                'Median duration',
                statistics.medianDurationMs
                  ? `${(statistics.medianDurationMs / 1000).toFixed(2)}s`
                  : '—',
                'Terminal runs only',
              ],
            ].map(([label, value, detail]) => (
              <Card key={label} className="py-4">
                <CardContent>
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
                </CardContent>
              </Card>
            ))}
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Execution explorer</h2>
                <p className="text-xs text-muted-foreground">
                  Search and filter persisted execution records.
                </p>
              </div>
              <div className="flex gap-2">
                <div className="relative w-64 max-w-full">
                  <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search ID, tool, event..."
                  />
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setNewestFirst((value) => !value)}
                  aria-label="Toggle sort order"
                >
                  <ArrowDownUp className="size-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    refresh().catch((cause: unknown) =>
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : 'Unable to refresh local workspace.',
                      ),
                    );
                  }}
                  aria-label="Refresh executions"
                >
                  <RefreshCw className="size-4" />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {(['all', 'completed', 'waiting_approval', 'failed', 'running'] as const).map(
                (value) => (
                  <Button
                    key={value}
                    size="sm"
                    variant={status === value ? 'secondary' : 'outline'}
                    onClick={() => setStatus(value)}
                    aria-pressed={status === value}
                  >
                    {value === 'all' ? 'All' : value.replaceAll('_', ' ')}
                  </Button>
                ),
              )}
            </div>
            {busy ? (
              <p role="status" className="text-xs text-muted-foreground">
                Generating executions… {progress ? `${progress.completed}/${progress.total}` : ''}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Card className="gap-0 overflow-hidden py-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Execution</TableHead>
                      <TableHead>Agent version</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Activity</TableHead>
                      <TableHead>Started</TableHead>
                      <TableHead>Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((record) => (
                      <TableRow key={record.execution.id}>
                        <TableCell>
                          <Link
                            className="font-mono text-xs text-primary hover:underline"
                            href={`/executions/${encodeURIComponent(record.execution.id)}`}
                          >
                            {record.execution.id}
                          </Link>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {record.execution.agentVersionId}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(record.execution.status)}>
                            {record.execution.status.replaceAll('_', ' ')}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{durationLabel(record)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {record.events.filter((event) => event.type === 'tool_call').length} tools
                          · {record.events.length} events
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {new Date(record.execution.startedAt).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {outcomeLabel(record)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {filtered.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="h-28 text-center text-sm text-muted-foreground"
                        >
                          No matching executions. Run a simulation to create one.
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
                <span>
                  Showing {filtered.length} of {records.length} persisted executions
                </span>
                <span>Local data · This browser only</span>
              </div>
            </Card>
          </section>
          <section className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
            <span>Simulation engine v1.0.0 · Seeded stochastic behaviour</span>
            <span>
              Completion {(statistics.completionRate * 100).toFixed(1)}% · 95% Wilson CI{' '}
              {(completionLower * 100).toFixed(0)}–{(completionUpper * 100).toFixed(0)}% · Mean{' '}
              {statistics.meanDurationMs.toFixed(0)}ms · P95 {statistics.p95DurationMs.toFixed(0)}ms
            </span>
          </section>
        </div>
      </main>
    </div>
  );
}
