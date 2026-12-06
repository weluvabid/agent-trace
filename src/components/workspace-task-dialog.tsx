'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import { SimulationSettingsDialog } from '@/features/executions/components/simulation-settings-dialog';
import { getAgentScenario } from '@/features/executions/config/scenarios';
import type { ScenarioId } from '@/features/executions/config/scenarios';
import { useSimulationConfiguration } from '@/features/executions/hooks/use-simulation-configuration';
import { useWorkspaceRuntime } from '@/components/workspace-runtime-context';

export function WorkspaceTaskDialog() {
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
