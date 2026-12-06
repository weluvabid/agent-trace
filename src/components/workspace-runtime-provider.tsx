'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { LoaderCircle, CircleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SimulationSettingsDialog } from '@/features/executions/components/simulation-settings-dialog';
import { getAgentScenario } from '@/features/executions/config/scenarios';
import type { ScenarioId } from '@/features/executions/config/scenarios';
import { useSimulationConfiguration } from '@/features/executions/hooks/use-simulation-configuration';
import type { ExecutionProvider } from '@/domain/model';
import { useSimulationRuntime } from '@/hooks/use-simulation-runtime';

interface WorkspaceRuntimeValue extends ReturnType<typeof useSimulationRuntime> {
  readonly provider: ExecutionProvider;
  readonly openTask: (provider: ExecutionProvider) => void;
}

const WorkspaceRuntimeContext = createContext<WorkspaceRuntimeValue | null>(null);

export function useWorkspaceRuntime(): WorkspaceRuntimeValue {
  const value = useContext(WorkspaceRuntimeContext);

  if (!value) {
    throw new Error('useWorkspaceRuntime must be used inside WorkspaceRuntimeProvider.');
  }

  return value;
}

function WorkspaceTaskDialog() {
  const runtime = useWorkspaceRuntime();
  const configuration = useSimulationConfiguration();
  const { openSettings } = configuration;
  const { provider, openTask } = runtime;

  useEffect(() => {
    const onCreate = (event: Event): void => {
      const action = (event as CustomEvent<string>).detail;

      if (action !== 'groq-task' && action !== 'local-task') return;

      openTask(action === 'groq-task' ? 'groq' : 'local_simulation');
      openSettings();
    };

    window.addEventListener('agenttrace:create', onCreate);

    return () => window.removeEventListener('agenttrace:create', onCreate);
  }, [openSettings, openTask]);

  const selectScenario = (scenarioId: ScenarioId): void => {
    configuration.setDraft((current) => ({
      ...current,
      scenarioId,
    }));
  };

  const run = (): void => {
    const scenario = getAgentScenario(configuration.draft.scenarioId);

    if (!scenario.providers.includes(provider)) {
      toast.error('This scenario is not available for the selected runtime.');

      return;
    }

    configuration.applySettings();
    runtime.startSimulation(provider === 'groq' ? 1 : configuration.draft.executionCount, {
      provider,
      inputText: scenario.prompt,
      seed: configuration.draft.seed,
      failureProbability: configuration.draft.failureProbability,
      approvalProbability:
        scenario.requiresApproval && provider === 'local_simulation'
          ? 100
          : configuration.draft.approvalProbability,
      maxRetries: configuration.draft.maxRetries,
    });

    toast.success(provider === 'groq' ? 'Groq execution submitted.' : 'Local execution submitted.');
  };

  return (
    <SimulationSettingsDialog
      open={configuration.settingsOpen}
      provider={provider}
      onOpenChange={configuration.setSettingsOpen}
      draft={configuration.draft}
      onDraftChange={configuration.setDraft}
      selectedPreset={configuration.selectedPreset}
      onPresetSelect={configuration.applyPreset}
      onScenarioChange={selectScenario}
      onApply={run}
    />
  );
}

export function WorkspaceRuntimeProvider({ children }: { readonly children: ReactNode }) {
  const runtime = useSimulationRuntime();
  const [provider, setProvider] = useState<ExecutionProvider>('local_simulation');
  const openTask = useCallback((nextProvider: ExecutionProvider) => setProvider(nextProvider), []);
  const value = useMemo<WorkspaceRuntimeValue>(
    () => ({ ...runtime, provider, openTask }),
    [runtime, provider, openTask],
  );

  return (
    <WorkspaceRuntimeContext.Provider value={value}>
      {children}
      <WorkspaceTaskDialog />
      {runtime.activeExecutionId
        ? (() => {
            const active = runtime.records.find(
              (record) => record.execution.id === runtime.activeExecutionId,
            );
            const waiting = active?.execution.status === 'waiting_approval';

            return (
              <div
                className="fixed bottom-4 left-1/2 z-50 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-3 rounded-full border bg-background/95 px-4 py-2.5 shadow-lg backdrop-blur"
                role="status"
                aria-live="polite"
              >
                {waiting ? (
                  <CircleAlert className="size-4 text-amber-500" />
                ) : (
                  <LoaderCircle className="size-4 animate-spin text-primary" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {waiting ? 'Waiting for approval' : 'Execution running'}
                  </p>
                  <p className="truncate font-mono text-[10px] text-muted-foreground">
                    {runtime.activeExecutionId}
                  </p>
                </div>
                <Badge variant={waiting ? 'outline' : 'secondary'}>
                  {waiting ? 'Approval' : 'Running'}
                </Badge>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0"
                  aria-label="Cancel execution"
                  disabled={runtime.cancelPending}
                  onClick={runtime.cancelSimulation}
                >
                  <X className="size-4" />
                </Button>
              </div>
            );
          })()
        : null}
    </WorkspaceRuntimeContext.Provider>
  );
}
