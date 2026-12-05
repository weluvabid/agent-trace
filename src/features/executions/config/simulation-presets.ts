import type { ScenarioId } from './scenarios';

export type SimulationPreset = 'healthy' | 'resilience' | 'human-control';

export const simulationPresets: {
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

export type SimulationDraft = {
  scenarioId: ScenarioId;
  executionCount: number;
  seed: number;
  failureProbability: number;
  approvalProbability: number;
  maxRetries: number;
};

export type SelectedPreset = SimulationPreset | 'custom';
