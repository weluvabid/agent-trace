import type { ToolName } from './tools';

export interface DecisionRequest {
  readonly input: string;
  readonly availableTools: readonly string[];
  readonly completedTools: readonly string[];
  readonly step: number;
}

export type AgentDecision =
  | {
      readonly type: 'tool_call';
      readonly tool: ToolName;
      readonly arguments: Readonly<Record<string, unknown>>;
    }
  | {
      readonly type: 'approval_required';
      readonly reason: string;
      readonly requestedAction: string;
    }
  | { readonly type: 'final'; readonly output: string };

export interface DecisionProvider {
  readonly id: string;
  decide(request: DecisionRequest): AgentDecision;
}

/**
 * Transparent rule-based policy used by the browser simulator.
 * This is an execution-policy model, not a language model.
 */
export class LocalSimulationDecisionProvider implements DecisionProvider {
  readonly id = 'local_simulation';

  decide(request: DecisionRequest): AgentDecision {
    const normalized = request.input.toLowerCase();
    const remaining = request.availableTools.filter(
      (tool) => !request.completedTools.includes(tool),
    );

    const metricRequested =
      normalized.includes('metric') ||
      normalized.includes('conversion rate') ||
      normalized.includes('account eligibility');

    if (metricRequested && remaining.includes('calculate_metric')) {
      return {
        type: 'tool_call',
        tool: 'calculate_metric',
        arguments: {
          metric: normalized.includes('account eligibility')
            ? 'account_eligibility'
            : 'conversion_rate',
        },
      };
    }

    if (normalized.includes('document') && remaining.includes('fetch_document')) {
      return { type: 'tool_call', tool: 'fetch_document', arguments: { documentId: 'policy-v3' } };
    }

    if (remaining.includes('search_knowledge_base')) {
      return {
        type: 'tool_call',
        tool: 'search_knowledge_base',
        arguments: { query: request.input.slice(0, 300) },
      };
    }

    if (remaining.includes('fetch_document')) {
      return { type: 'tool_call', tool: 'fetch_document', arguments: { documentId: 'policy-v3' } };
    }

    return {
      type: 'final',
      output: 'The available evidence has been collected and the simulated task is complete.',
    };
  }
}
