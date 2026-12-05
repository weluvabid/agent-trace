'use client';

import { useMemo, useState } from 'react';
import { Bot, ChevronDown, Cpu, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ExecutionProvider } from '@/domain/model';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ExecutionGrid } from '@/components/execution-grid';
import { ExecutionStatistics } from '@/features/executions/components/execution-statistics';
import { SimulationSettingsDialog } from '@/features/executions/components/simulation-settings-dialog';
import { useSimulationConfiguration } from '@/features/executions/hooks/use-simulation-configuration';
import { useSimulationRuntime } from '@/hooks/use-simulation-runtime';
import { analysePopulation, wilsonInterval } from '@/runtime/statistics';

export function ExecutionExplorer() {
  const [provider, setProvider] = useState<ExecutionProvider>('local_simulation');
  const {
    records,
    busy,
    activeExecutionId,
    runtimeError,
    workspaceError,
    hydrated,
    startSimulation,
    cancelSimulation,
  } = useSimulationRuntime();
  const {
    draft,
    setDraft,
    selectedPreset,
    settingsOpen,
    setSettingsOpen,
    applyPreset,
    openSettings,
    applySettings,
  } = useSimulationConfiguration();

  const statistics = useMemo(() => analysePopulation(records), [records]);
  const completionInterval = useMemo(
    () => wilsonInterval(statistics.completed, statistics.sampleSize),
    [statistics.completed, statistics.sampleSize],
  );

  const runSimulation = (): void => {
    applySettings();
    startSimulation(provider === 'groq' ? 1 : draft.executionCount, {
      provider,
      inputText: draft.inputText,
      seed: draft.seed,
      failureProbability: draft.failureProbability,
      approvalProbability: draft.approvalProbability,
      maxRetries: draft.maxRetries,
    });
  };

  const openNewTask = (nextProvider: ExecutionProvider): void => {
    setProvider(nextProvider);
    openSettings();
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="min-w-0">
        <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6">
          {runtimeError || workspaceError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {runtimeError ?? workspaceError}
            </p>
          ) : null}

          <section className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-widest text-muted-foreground">
                Observability / Execution log
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">Executions</h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Each row is one agent attempt at your task. Open a run to inspect the decisions,
                tool calls, retries and approval steps that produced its outcome.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                An execution is one attempt by the selected agent runtime. Use local simulation for
                reproducible behaviour or Groq for live model inference.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {busy && activeExecutionId ? (
                <Button variant="outline" onClick={cancelSimulation}>
                  Cancel current
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button disabled={busy || !hydrated}>
                    <Plus className="mr-2 size-4" />
                    New Agent Task
                    <ChevronDown className="ml-2 size-4 opacity-70" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onSelect={() => openNewTask('local_simulation')}>
                    <Cpu className="mr-2 size-4" />
                    Local
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => openNewTask('groq')}>
                    <Bot className="mr-2 size-4" />
                    Groq
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </section>

          <SimulationSettingsDialog
            open={settingsOpen}
            provider={provider}
            onOpenChange={setSettingsOpen}
            draft={draft}
            onDraftChange={setDraft}
            selectedPreset={selectedPreset}
            onPresetSelect={applyPreset}
            onApply={runSimulation}
          />

          <ExecutionStatistics statistics={statistics} />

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
            <span>
              {provider === 'groq'
                ? 'Groq inference · Local fixture-backed tools · One execution per request'
                : 'Local simulation · Seeded, reproducible behaviour · No external inference'}
            </span>
            <span>
              Completion {(statistics.completionRate * 100).toFixed(1)}% · 95% Wilson CI{' '}
              {(completionInterval[0] * 100).toFixed(0)}–{(completionInterval[1] * 100).toFixed(0)}%
              · Mean {statistics.meanDurationMs.toFixed(0)}ms · P95{' '}
              {statistics.p95DurationMs.toFixed(0)}ms
            </span>
          </section>
        </div>
      </div>
    </div>
  );
}
