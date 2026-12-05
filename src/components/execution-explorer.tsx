'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { ExecutionProvider } from '@/domain/model';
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
    cancelPending,
    runtimeError,
    workspaceError,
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

  useEffect(() => {
    if (runtimeError) toast.error(runtimeError);
  }, [runtimeError]);

  useEffect(() => {
    if (workspaceError) toast.error(workspaceError);
  }, [workspaceError]);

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
    toast.success(provider === 'groq' ? 'Groq execution submitted.' : 'Local execution submitted.');
  };

  const openNewTask = (nextProvider: ExecutionProvider): void => {
    setProvider(nextProvider);
    openSettings();
  };

  useEffect(() => {
    const handleCreate = (event: Event): void => {
      const action = (event as CustomEvent<string>).detail;

      if (action === 'local-task') openNewTask('local_simulation');

      if (action === 'groq-task') openNewTask('groq');
    };

    window.addEventListener('agenttrace:create', handleCreate);
    const pending = window.sessionStorage.getItem('agenttrace:pending-create');

    if (pending === 'local-task' || pending === 'groq-task') {
      window.sessionStorage.removeItem('agenttrace:pending-create');
      handleCreate(new CustomEvent('agenttrace:create', { detail: pending }));
    }

    return () => window.removeEventListener('agenttrace:create', handleCreate);
  });

  return (
    <div className="flex min-h-full flex-col bg-background">
      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-screen-2xl space-y-6 p-4 sm:p-6 lg:p-8">
          <section className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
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
            {busy && activeExecutionId ? (
              <Button variant="outline" onClick={cancelSimulation} disabled={cancelPending}>
                {cancelPending ? 'Stopping…' : 'Cancel current'}
              </Button>
            ) : null}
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
              <h2 className="text-base font-semibold">Execution explorer</h2>
              <p className="text-xs text-muted-foreground">
                Search, filter, sort and paginate persisted executions. Select an execution to
                inspect its trace.
              </p>
            </div>
            <ExecutionGrid records={records} />
          </section>
          <section className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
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
