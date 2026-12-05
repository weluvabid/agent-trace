'use client';

import { useCallback, useState } from 'react';
import {
  simulationPresets,
  type SelectedPreset,
  type SimulationDraft,
} from '@/features/executions/config/simulation-presets';

const INITIAL_DRAFT: SimulationDraft = {
  executionCount: 5,
  scenarioId: 'refund-policy-lookup',
  seed: 48291,
  failureProbability: 8,
  approvalProbability: 0,
  maxRetries: 2,
};

export function useSimulationConfiguration() {
  const [draft, setDraft] = useState<SimulationDraft>(INITIAL_DRAFT);
  const [configuration, setConfiguration] = useState<SimulationDraft>(INITIAL_DRAFT);
  const [selectedPreset, setSelectedPreset] = useState<SelectedPreset>('custom');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const applyPreset = useCallback((preset: SelectedPreset): void => {
    setSelectedPreset(preset);

    if (preset === 'custom') return;

    const selected = simulationPresets.find((item) => item.id === preset);

    if (!selected) return;

    const apply = (current: SimulationDraft): SimulationDraft => ({
      ...current,
      failureProbability: selected.failureProbability,
      approvalProbability: selected.approvalProbability,
      maxRetries: selected.maxRetries,
    });

    setDraft(apply);
    setConfiguration(apply);
  }, []);

  const openSettings = useCallback((): void => {
    setDraft(configuration);
    setSettingsOpen(true);
  }, [configuration]);

  const applySettings = useCallback((): void => {
    setConfiguration(draft);

    const matchingPreset = simulationPresets.find(
      (preset) =>
        preset.failureProbability === draft.failureProbability &&
        preset.approvalProbability === draft.approvalProbability &&
        preset.maxRetries === draft.maxRetries,
    );

    setSelectedPreset(matchingPreset?.id ?? 'custom');
    setSettingsOpen(false);
  }, [draft]);

  return {
    configuration,
    draft,
    setDraft,
    selectedPreset,
    settingsOpen,
    setSettingsOpen,
    applyPreset,
    openSettings,
    applySettings,
  };
}
