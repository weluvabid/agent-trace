'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Slider } from '@/components/ui/slider';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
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
import { indexedDbExecutionRepository } from '@/persistence/repository';
import { recoverStaleExecutions } from '@/persistence/database';
import { DEFAULT_SIMULATION_CONFIG } from '@/runtime/contracts';
import type { RuntimeMessage, SimulationRecord } from '@/runtime/contracts';
import { SimulationWorkerClient } from '@/runtime/worker-client';
import { analysePopulation, wilsonInterval } from '@/runtime/statistics';
import { ExecutionGrid } from '@/components/execution-grid';

type SimulationPreset = 'healthy' | 'resilience' | 'human-control';

const simulationPresets: {
  id: SimulationPreset;
  label: string;
  description: string;
  failureProbability: number;
  approvalProbability: number;
  maxRetries: number;
}[] = [
  {
    id: 'healthy',
    label: 'Healthy run',
    description: 'Low tool failure, no approval gate. See the normal execution path.',
    failureProbability: 2,
    approvalProbability: 0,
    maxRetries: 1,
  },
  {
    id: 'resilience',
    label: 'Tool resilience',
    description: 'More tool failures and retries. See recovery and exhausted retry paths.',
    failureProbability: 30,
    approvalProbability: 0,
    maxRetries: 3,
  },
  {
    id: 'human-control',
    label: 'Human approval',
    description:
      'Frequent approval requests. Resolve one in the inspector and watch its status update.',
    failureProbability: 8,
    approvalProbability: 65,
    maxRetries: 2,
  },
];

type SimulationDraft = {
  executionCount: number;
  inputText: string;
  seed: number;
  failureProbability: number;
  approvalProbability: number;
  maxRetries: number;
};

type SelectedPreset = SimulationPreset | 'custom';

export function ExecutionExplorer() {
  const [records, setRecords] = useState<SimulationRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [executionCount, setExecutionCount] = useState(5);
  const [inputText, setInputText] = useState(
    'Research the refund policy and summarise the relevant evidence.',
  );
  const [seed, setSeed] = useState(48291);
  const [failureProbability, setFailureProbability] = useState(8);
  const [approvalProbability, setApprovalProbability] = useState(10);
  const [maxRetries, setMaxRetries] = useState(2);
  const [selectedPreset, setSelectedPreset] = useState<SelectedPreset>('custom');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = useState<SimulationDraft>({
    executionCount: 5,
    inputText: 'Research the refund policy and summarise the relevant evidence.',
    seed: 48291,
    failureProbability: 8,
    approvalProbability: 10,
    maxRetries: 2,
  });
  const [, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [activeExecutionId, setActiveExecutionId] = useState<string | null>(null);
  const [, setError] = useState<string | null>(null);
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

  const applyPreset = (preset: SelectedPreset): void => {
    setSelectedPreset(preset);

    if (preset === 'custom') return;

    const selected = simulationPresets.find((item) => item.id === preset);

    if (!selected) return;

    setFailureProbability(selected.failureProbability);
    setApprovalProbability(selected.approvalProbability);
    setMaxRetries(selected.maxRetries);
  };

  const openSettings = (): void => {
    setDraft({
      executionCount,
      inputText,
      seed,
      failureProbability,
      approvalProbability,
      maxRetries,
    });
    setSettingsOpen(true);
  };

  const applySettings = (): void => {
    setExecutionCount(draft.executionCount);
    setInputText(draft.inputText);
    setSeed(draft.seed);
    setFailureProbability(draft.failureProbability);
    setApprovalProbability(draft.approvalProbability);
    setMaxRetries(draft.maxRetries);

    const matchingPreset = simulationPresets.find(
      (preset) =>
        preset.failureProbability === draft.failureProbability &&
        preset.approvalProbability === draft.approvalProbability &&
        preset.maxRetries === draft.maxRetries,
    );

    setSelectedPreset(matchingPreset?.id ?? 'custom');
    setSettingsOpen(false);
  };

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

    const recoveryInterval = window.setInterval(() => {
      recoverStaleExecutions()
        .then((recovered) => {
          if (recovered > 0) return refresh();

          return undefined;
        })
        .catch((cause: unknown) => {
          setError(
            cause instanceof Error ? cause.message : 'Unable to recover interrupted executions.',
          );
        });
    }, 15_000);

    return () => {
      window.clearInterval(recoveryInterval);
      unsubscribe();
      channel.close();
      worker.dispose();
      workerRef.current = null;
    };
  }, [refresh, startSimulation]);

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
      <div className="min-w-0">
        <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6">
          <section className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-widest text-muted-foreground">
                Observability / Execution log
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">Executions</h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Each row is one simulated attempt at your task. Open a run to inspect the decisions,
                tool calls, retries and approval steps that produced its outcome.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                An execution is one attempt by the simulated agent to complete the task. Run several
                to see how failures, retries and approvals change the results.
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
                <Play className="mr-2 size-4" /> Run {executionCount} runs
              </Button>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-1">
              <FieldLabel htmlFor="simulation-preset">Behaviour preset</FieldLabel>
              <Select
                disabled={busy}
                value={selectedPreset}
                onValueChange={(value) => applyPreset(value as SelectedPreset)}
              >
                <SelectTrigger id="simulation-preset" className="w-full sm:max-w-xs">
                  <SelectValue placeholder="Choose a behaviour preset" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="custom">Custom configuration</SelectItem>
                  {simulationPresets.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {preset.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {selectedPreset === 'custom'
                  ? 'Custom parameters. Open settings to review or adjust the execution.'
                  : simulationPresets.find((preset) => preset.id === selectedPreset)?.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Simulation settings"
                title="Simulation settings"
                onClick={openSettings}
                disabled={busy}
              >
                <Settings2 className="size-4" />
              </Button>
            </div>
          </section>

          <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
            <DialogContent className="flex max-h-[92dvh] max-w-2xl flex-col gap-0 overflow-hidden p-0">
              <DialogHeader className="shrink-0 border-b px-6 py-5 sm:px-7">
                <DialogTitle>Simulation settings</DialogTitle>
                <DialogDescription>
                  Customise the selected behaviour profile before generating executions.
                </DialogDescription>
              </DialogHeader>
              <form
                className="flex min-h-0 flex-1 flex-col"
                onSubmit={(event) => {
                  event.preventDefault();
                  applySettings();
                }}
              >
                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-6">
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="agent-task">Agent task</FieldLabel>
                      <Input
                        id="agent-task"
                        value={draft.inputText}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, inputText: event.target.value }))
                        }
                        maxLength={12000}
                        placeholder="Describe the task for the simulated agent"
                      />
                      <FieldDescription>
                        Describe the objective the simulated agent should complete.
                      </FieldDescription>
                    </Field>
                    <FieldSet>
                      <FieldLegend>Execution parameters</FieldLegend>
                      <FieldGroup className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                        <Field>
                          <div className="flex justify-between gap-3">
                            <FieldLabel htmlFor="execution-count">Executions</FieldLabel>
                            <output className="font-mono text-xs tabular-nums">
                              {draft.executionCount}
                            </output>
                          </div>
                          <Slider
                            id="execution-count"
                            aria-label="Executions"
                            min={1}
                            max={100}
                            step={1}
                            value={[draft.executionCount]}
                            onValueChange={([value]) =>
                              setDraft((current) => ({
                                ...current,
                                executionCount: value ?? current.executionCount,
                              }))
                            }
                          />
                        </Field>
                        <Field>
                          <div className="flex justify-between gap-3">
                            <FieldLabel htmlFor="tool-failure-probability">
                              Tool failure probability
                            </FieldLabel>
                            <output className="font-mono text-xs tabular-nums">
                              {draft.failureProbability}%
                            </output>
                          </div>
                          <Slider
                            id="tool-failure-probability"
                            aria-label="Tool failure probability"
                            min={0}
                            max={50}
                            step={1}
                            value={[draft.failureProbability]}
                            onValueChange={([value]) =>
                              setDraft((current) => ({
                                ...current,
                                failureProbability: value ?? current.failureProbability,
                              }))
                            }
                          />
                        </Field>
                        <Field>
                          <div className="flex justify-between gap-3">
                            <FieldLabel htmlFor="approval-probability">
                              Approval probability
                            </FieldLabel>
                            <output className="font-mono text-xs tabular-nums">
                              {draft.approvalProbability}%
                            </output>
                          </div>
                          <Slider
                            id="approval-probability"
                            aria-label="Approval probability"
                            min={0}
                            max={100}
                            step={1}
                            value={[draft.approvalProbability]}
                            onValueChange={([value]) =>
                              setDraft((current) => ({
                                ...current,
                                approvalProbability: value ?? current.approvalProbability,
                              }))
                            }
                          />
                        </Field>
                        <Field>
                          <div className="flex justify-between gap-3">
                            <FieldLabel htmlFor="maximum-retries">Maximum retries</FieldLabel>
                            <output className="font-mono text-xs tabular-nums">
                              {draft.maxRetries}
                            </output>
                          </div>
                          <Slider
                            id="maximum-retries"
                            aria-label="Maximum retries"
                            min={0}
                            max={5}
                            step={1}
                            value={[draft.maxRetries]}
                            onValueChange={([value]) =>
                              setDraft((current) => ({
                                ...current,
                                maxRetries: value ?? current.maxRetries,
                              }))
                            }
                          />
                        </Field>
                      </FieldGroup>
                    </FieldSet>
                    <Field className="max-w-sm">
                      <FieldLabel htmlFor="simulation-seed">Reproducibility seed</FieldLabel>
                      <Input
                        id="simulation-seed"
                        className="font-mono"
                        type="number"
                        min="0"
                        max="4294967295"
                        step="1"
                        value={draft.seed}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            seed: Math.min(
                              4294967295,
                              Math.max(0, Number(event.target.value) || 0),
                            ),
                          }))
                        }
                      />
                      <FieldDescription>
                        Use the same seed and configuration to reproduce the same logical run
                        sequence.
                      </FieldDescription>
                    </Field>
                  </FieldGroup>
                  <FieldDescription>
                    <span className="font-medium text-foreground">How these controls work:</span>{' '}
                    Tool failure probability is sampled for each tool attempt; approval probability
                    is sampled once per execution. Small batches will not necessarily match the
                    exact percentages. Maximum retries counts additional attempts after a failed
                    tool call. Reusing the same seed and configuration reproduces the same logical
                    run sequence.
                  </FieldDescription>
                </div>
                <DialogFooter className="shrink-0 border-t px-5 py-4 sm:px-6">
                  <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={!draft.inputText.trim()}>
                    Apply settings
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Executions', String(statistics.sampleSize), 'Saved simulated attempts'],
              [
                'Completed',
                `${statistics.completed}/${statistics.sampleSize}`,
                'Reached a completed state',
              ],
              ['Failed', String(statistics.failed), 'Ended before producing a result'],
              [
                'Median duration',
                statistics.medianDurationMs
                  ? `${(statistics.medianDurationMs / 1000).toFixed(2)}s`
                  : '—',
                'Completed, failed or cancelled runs',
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
            <div>
              <h2 className="text-sm font-semibold">Execution explorer</h2>
              <p className="text-xs text-muted-foreground">
                Search, filter, sort and paginate persisted executions. Select an execution to
                inspect its trace.
              </p>
            </div>
            <ExecutionGrid records={records} />
            <Collapsible className="rounded-lg border bg-card/40 px-4 py-3 text-xs">
              <CollapsibleTrigger className="font-medium text-foreground">
                How to read an execution
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="mt-3 grid gap-3 text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
                  <p>
                    <span className="font-medium text-foreground">Status</span>
                    <br />
                    Where the run is in its lifecycle: running, waiting for approval, completed or
                    failed.
                  </p>
                  <p>
                    <span className="font-medium text-foreground">Duration</span>
                    <br />
                    Elapsed time for finished runs; active runs show their current state instead.
                  </p>
                  <p>
                    <span className="font-medium text-foreground">Tools and events</span>
                    <br />
                    Tools are actions requested from tools. Events are all recorded steps, including
                    inputs, planning and results.
                  </p>
                  <p>
                    <span className="font-medium text-foreground">Outcome</span>
                    <br />A short explanation of how the run ended or what it is waiting for.
                  </p>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </section>
          <section className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
            <span>Local simulation · Seeded, reproducible behaviour · Not live LLM inference</span>
            <span>
              Completion {(statistics.completionRate * 100).toFixed(1)}% · 95% Wilson CI{' '}
              {(completionLower * 100).toFixed(0)}–{(completionUpper * 100).toFixed(0)}% · Mean{' '}
              {statistics.meanDurationMs.toFixed(0)}ms · P95 {statistics.p95DurationMs.toFixed(0)}ms
            </span>
          </section>
        </div>
      </div>
    </div>
  );
}
