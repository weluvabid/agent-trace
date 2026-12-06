import type { SimulationRecord } from '@/runtime/contracts';

export interface AgentRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export const DEFAULT_AGENTS: readonly AgentRecord[] = [
  {
    id: 'agent_groq',
    name: 'Groq research agent',
    description: 'LLM-driven agent using Groq inference and local fixture-backed tools.',
  },
  {
    id: 'agent_local_simulation',
    name: 'Local simulation agent',
    description: 'Rule-based agent policy used by the deterministic browser simulator.',
  },
];

export function belongsToAgent(record: SimulationRecord, agentId: string): boolean {
  if (agentId === 'agent_groq') {
    return (
      record.execution.provider === 'groq' ||
      record.execution.agentVersionId.startsWith('agent_groq_')
    );
  }

  return (
    record.execution.provider === 'local_simulation' ||
    record.execution.agentVersionId.startsWith('agent_local_simulation_v')
  );
}

export const PAGE_SIZES = [10, 25, 50] as const;
