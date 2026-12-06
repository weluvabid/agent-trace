'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { CircleAlert, LoaderCircle } from 'lucide-react';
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
  const notifiedExecutionRef = useRef<string | null>(null);
  const terminalNotifiedRef = useRef<string | null>(null);
  const approvalToastExecutionRef = useRef<string | null>(null);
  const approvalToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const executionId = runtime.activeExecutionId;
    const trackedExecutionId = executionId ?? notifiedExecutionRef.current;

    if (!trackedExecutionId) return;

    const record = runtime.records.find((item) => item.execution.id === trackedExecutionId);

    if (!record) return;

    const status = record.execution.status;
    const toastId = `execution-${trackedExecutionId}`;

    if (status === 'running' || status === 'waiting_approval') {
      notifiedExecutionRef.current = trackedExecutionId;
      const waiting = status === 'waiting_approval';

      if (waiting && approvalToastExecutionRef.current !== trackedExecutionId) {
        if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);

        approvalToastExecutionRef.current = trackedExecutionId;
        approvalToastTimerRef.current = setTimeout(() => {
          toast.dismiss(toastId);
          approvalToastTimerRef.current = null;
          approvalToastExecutionRef.current = null;
        }, 30_000);
      } else if (!waiting && approvalToastExecutionRef.current === trackedExecutionId) {
        if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);

        approvalToastTimerRef.current = null;
        approvalToastExecutionRef.current = null;
      }

      toast.custom(
        (id) => (
          <div className="flex w-[min(92vw,390px)] items-start gap-3 rounded-lg border bg-background p-4 text-foreground shadow-lg">
            {waiting ? (
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />
            ) : (
              <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">
                  {waiting ? 'Waiting for approval' : 'Execution running'}
                </p>
                <Badge variant={waiting ? 'outline' : 'secondary'}>
                  {waiting ? 'Approval' : 'Running'}
                </Badge>
              </div>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
                {trackedExecutionId}
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={runtime.cancelPending}
                  onClick={runtime.cancelSimulation}
                >
                  {waiting ? 'Cancel Task' : 'Cancel'}
                </Button>
                {waiting ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      toast.dismiss(id);

                      if (approvalToastTimerRef.current)
                        clearTimeout(approvalToastTimerRef.current);

                      approvalToastTimerRef.current = null;
                      approvalToastExecutionRef.current = null;
                    }}
                  >
                    Dismiss
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        ),
        {
          id: toastId,
          duration: Infinity,
          position: 'bottom-right',
        },
      );

      return;
    }

    if (status !== 'completed' && status !== 'failed' && status !== 'cancelled') return;

    if (terminalNotifiedRef.current === trackedExecutionId) return;

    terminalNotifiedRef.current = trackedExecutionId;
    toast.dismiss(toastId);

    if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);

    approvalToastTimerRef.current = null;
    approvalToastExecutionRef.current = null;

    if (status === 'completed') {
      toast.success('Task completed', { duration: 3_000 });
    } else if (status === 'failed') {
      toast.error('Task failed', { duration: 6_000 });
    } else if (status === 'cancelled') {
      toast.message('Task cancelled', { duration: 3_000 });
    } else {
      return;
    }

    notifiedExecutionRef.current = null;
  }, [runtime.activeExecutionId, runtime.cancelPending, runtime.cancelSimulation, runtime.records]);

  useEffect(
    () => () => {
      if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);
    },
    [],
  );

  return (
    <WorkspaceRuntimeContext.Provider value={value}>
      {children}
      <WorkspaceTaskDialog />
    </WorkspaceRuntimeContext.Provider>
  );
}
