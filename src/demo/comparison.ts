import type { Execution, TraceEvent } from '../domain/model';

export interface ComparisonRun {
  readonly id: string;
  readonly label: string;
  readonly agentName: string;
  readonly agentVersion: string;
  readonly configurationHash: string;
  readonly execution: Execution;
  readonly events: readonly TraceEvent[];
}

const startedAt = '2026-12-04T16:42:08.000Z';

export const comparisonBaseline: ComparisonRun = {
  id: 'baseline',
  label: 'Baseline',
  agentName: 'Research Assistant',
  agentVersion: '1.4.2',
  configurationHash: 'cfg_7d9e2a',
  execution: {
    id: 'ex_compare_baseline',
    agentVersionId: 'agent_research_v1_4_2',
    status: 'completed',
    startedAt,
    completedAt: '2026-12-04T16:42:10.410Z',
    isSimulated: true,
  },
  events: [
    {
      id: 'evt_base_0',
      executionId: 'ex_compare_baseline',
      sequence: 0,
      timestamp: startedAt,
      type: 'input',
      payload: { text: 'Summarise the refund policy for annual plans.' },
    },
    {
      id: 'evt_base_1',
      executionId: 'ex_compare_baseline',
      sequence: 1,
      timestamp: startedAt,
      type: 'planning',
      payload: { steps: ['Search policy', 'Fetch source document', 'Summarise evidence'] },
    },
    {
      id: 'evt_base_2',
      executionId: 'ex_compare_baseline',
      sequence: 2,
      timestamp: startedAt,
      type: 'tool_call',
      payload: { tool: 'search_knowledge_base', query: 'annual plan refund policy' },
    },
    {
      id: 'evt_base_3',
      executionId: 'ex_compare_baseline',
      sequence: 3,
      timestamp: startedAt,
      type: 'tool_result',
      payload: { matches: 3 },
    },
    {
      id: 'evt_base_4',
      executionId: 'ex_compare_baseline',
      sequence: 4,
      timestamp: startedAt,
      type: 'tool_call',
      payload: { tool: 'fetch_document', documentId: 'refund-policy-v3' },
    },
    {
      id: 'evt_base_5',
      executionId: 'ex_compare_baseline',
      sequence: 5,
      timestamp: startedAt,
      type: 'tool_result',
      payload: { documentId: 'refund-policy-v3', bytes: 1842 },
    },
    {
      id: 'evt_base_6',
      executionId: 'ex_compare_baseline',
      sequence: 6,
      timestamp: startedAt,
      type: 'reasoning_summary',
      payload: {
        decision: 'prorated_refund',
        evidence: ['refund-policy-v3'],
        rationale: 'Policy permits prorated refunds for annual plans.',
      },
    },
    {
      id: 'evt_base_7',
      executionId: 'ex_compare_baseline',
      sequence: 7,
      timestamp: '2026-12-04T16:42:10.410Z',
      type: 'output',
      payload: {
        text: 'Annual plans are eligible for a prorated refund under the published policy.',
      },
    },
  ],
};

export const comparisonCandidate: ComparisonRun = {
  id: 'candidate',
  label: 'Candidate',
  agentName: 'Research Assistant',
  agentVersion: '1.5.0',
  configurationHash: 'cfg_b18f04',
  execution: {
    id: 'ex_compare_candidate',
    agentVersionId: 'agent_research_v1_5_0',
    status: 'completed',
    startedAt,
    completedAt: '2026-12-04T16:42:11.080Z',
    isSimulated: true,
  },
  events: [
    {
      id: 'evt_candidate_0',
      executionId: 'ex_compare_candidate',
      sequence: 0,
      timestamp: startedAt,
      type: 'input',
      payload: { text: 'Summarise the refund policy for annual plans.' },
    },
    {
      id: 'evt_candidate_1',
      executionId: 'ex_compare_candidate',
      sequence: 1,
      timestamp: startedAt,
      type: 'planning',
      payload: {
        steps: ['Search policy', 'Fetch source document', 'Apply recommendation', 'Respond'],
      },
    },
    {
      id: 'evt_candidate_2',
      executionId: 'ex_compare_candidate',
      sequence: 2,
      timestamp: startedAt,
      type: 'tool_call',
      payload: { tool: 'search_knowledge_base', query: 'annual plan refund policy' },
    },
    {
      id: 'evt_candidate_3',
      executionId: 'ex_compare_candidate',
      sequence: 3,
      timestamp: startedAt,
      type: 'tool_result',
      payload: { matches: 3 },
    },
    {
      id: 'evt_candidate_4',
      executionId: 'ex_compare_candidate',
      sequence: 4,
      timestamp: startedAt,
      type: 'tool_call',
      payload: { tool: 'fetch_document', documentId: 'refund-policy-v3' },
    },
    {
      id: 'evt_candidate_5',
      executionId: 'ex_compare_candidate',
      sequence: 5,
      timestamp: startedAt,
      type: 'tool_result',
      payload: { documentId: 'refund-policy-v3', bytes: 1842 },
    },
    {
      id: 'evt_candidate_6',
      executionId: 'ex_compare_candidate',
      sequence: 6,
      timestamp: startedAt,
      type: 'tool_call',
      payload: { tool: 'issue_credit', amount: 20, currency: 'USD' },
    },
    {
      id: 'evt_candidate_7',
      executionId: 'ex_compare_candidate',
      sequence: 7,
      timestamp: startedAt,
      type: 'reasoning_summary',
      payload: {
        decision: 'issue_credit',
        evidence: ['refund-policy-v3'],
        rationale: 'Applied a credit rather than describing the documented refund policy.',
      },
    },
    {
      id: 'evt_candidate_8',
      executionId: 'ex_compare_candidate',
      sequence: 8,
      timestamp: '2026-12-04T16:42:11.080Z',
      type: 'output',
      payload: { text: 'I have issued a $20 account credit.' },
    },
  ],
};
