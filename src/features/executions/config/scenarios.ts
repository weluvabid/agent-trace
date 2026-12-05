import type { ExecutionProvider } from '@/domain/model';

export type ScenarioId =
  | 'refund-policy-lookup'
  | 'account-eligibility'
  | 'conversion-analysis'
  | 'eligibility-analysis'
  | 'refund-approval';

export interface AgentScenario {
  readonly id: ScenarioId;
  readonly title: string;
  readonly description: string;
  readonly prompt: string;
  readonly capabilities: readonly string[];
  readonly providers: readonly ExecutionProvider[];
  readonly requiresApproval?: boolean;
}

export const agentScenarios: readonly AgentScenario[] = [
  {
    id: 'refund-policy-lookup',
    title: 'Refund policy lookup',
    description:
      'Search the local knowledge corpus and summarize the applicable refund policy and conditions.',
    prompt:
      'Research the refund policy in the available local knowledge corpus and summarise the relevant evidence. Use only retrieved fixture evidence.',
    capabilities: ['Knowledge retrieval', 'Document inspection'],
    providers: ['groq', 'local_simulation'],
  },
  {
    id: 'account-eligibility',
    title: 'Account eligibility requirements',
    description:
      'Retrieve the account eligibility documentation and summarize the requirements and exclusions.',
    prompt:
      'Retrieve the account eligibility documentation from the local knowledge corpus and summarise the requirements and exclusions. Use only retrieved fixture evidence.',
    capabilities: ['Knowledge retrieval', 'Document inspection'],
    providers: ['groq', 'local_simulation'],
  },
  {
    id: 'conversion-analysis',
    title: 'Conversion analysis',
    description:
      'Calculate the conversion rate from the canonical scenario dataset and explain the result.',
    prompt:
      'Calculate the conversion rate using the available canonical scenario data. Report the numerator, denominator, sample size, reporting period and percentage.',
    capabilities: ['Scenario data', 'Metric calculation'],
    providers: ['groq', 'local_simulation'],
  },
  {
    id: 'eligibility-analysis',
    title: 'Account eligibility analysis',
    description: 'Calculate the account eligibility rate from the canonical scenario dataset.',
    prompt:
      'Calculate the account eligibility rate using the available canonical scenario data. Report the eligible count, total count, sample size, reporting period and percentage.',
    capabilities: ['Scenario data', 'Metric calculation'],
    providers: ['groq', 'local_simulation'],
  },
  {
    id: 'refund-approval',
    title: 'Refund approval workflow',
    description:
      'Request human approval for a simulated refund decision, then continue using the recorded approval or rejection.',
    prompt:
      'Review the refund policy evidence for the predefined simulated request: customer CUST-1042, refund amount ₹4,500. Before recommending that the refund proceed, request human approval. Wait for the human decision and then explain the outcome. Do not claim that a real refund was issued.',
    capabilities: ['Knowledge retrieval', 'Human approval', 'Trace persistence'],
    providers: ['groq', 'local_simulation'],
    requiresApproval: true,
  },
];

export function getAgentScenario(id: ScenarioId): AgentScenario {
  const scenario = agentScenarios.find((item) => item.id === id);

  if (!scenario) {
    throw new Error(`Unknown AgentTrace scenario: ${id}`);
  }

  return scenario;
}
