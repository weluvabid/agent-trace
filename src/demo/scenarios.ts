import type { Execution, TraceEvent } from '../domain/model';

export interface DemoScenario {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly execution: Execution;
  readonly events: readonly TraceEvent[];
}

const timestamp = '2026-12-04T16:42:08.000Z';

export const demoScenarios: readonly DemoScenario[] = [
  {
    id: 'successful-research',
    title: 'Successful research run',
    description:
      'A knowledge retrieval task completes with two tool calls and a structured response.',
    execution: {
      id: 'ex_demo_success',
      agentVersionId: 'agent_research_v1_4_2',
      status: 'completed',
      startedAt: timestamp,
      completedAt: '2026-12-04T16:42:10.410Z',
      isSimulated: true,
    },
    events: [
      {
        id: 'evt_success_0',
        executionId: 'ex_demo_success',
        sequence: 0,
        timestamp,
        type: 'input',
        payload: { text: 'Summarise the refund policy for annual plans.' },
      },
      {
        id: 'evt_success_1',
        executionId: 'ex_demo_success',
        sequence: 1,
        timestamp,
        type: 'planning',
        payload: { steps: ['Search policy', 'Fetch source document', 'Summarise evidence'] },
      },
      {
        id: 'evt_success_2',
        executionId: 'ex_demo_success',
        sequence: 2,
        timestamp,
        type: 'tool_call',
        payload: { tool: 'search_knowledge_base', query: 'annual plan refund policy' },
      },
      {
        id: 'evt_success_3',
        executionId: 'ex_demo_success',
        sequence: 3,
        timestamp,
        type: 'tool_result',
        payload: { matches: 3 },
      },
      {
        id: 'evt_success_4',
        executionId: 'ex_demo_success',
        sequence: 4,
        timestamp,
        type: 'tool_call',
        payload: { tool: 'fetch_document', documentId: 'refund-policy-v3' },
      },
      {
        id: 'evt_success_5',
        executionId: 'ex_demo_success',
        sequence: 5,
        timestamp,
        type: 'tool_result',
        payload: { documentId: 'refund-policy-v3', bytes: 1842 },
      },
      {
        id: 'evt_success_6',
        executionId: 'ex_demo_success',
        sequence: 6,
        timestamp,
        type: 'reasoning_summary',
        payload: {
          decision: 'prorated_refund',
          evidence: ['refund-policy-v3'],
          rationale: 'Policy permits prorated refunds for annual plans.',
        },
      },
      {
        id: 'evt_success_7',
        executionId: 'ex_demo_success',
        sequence: 7,
        timestamp,
        type: 'output',
        payload: {
          text: 'Annual plans are eligible for a prorated refund under the published policy.',
        },
      },
    ],
  },
  {
    id: 'tool-retry-recovery',
    title: 'Tool failure and recovery',
    description:
      'A transient tool timeout is recorded, retried within a bounded policy, and recovered.',
    execution: {
      id: 'ex_demo_retry',
      agentVersionId: 'agent_support_v2_1_0',
      status: 'completed',
      startedAt: timestamp,
      completedAt: '2026-12-04T16:42:16.020Z',
      isSimulated: true,
    },
    events: [
      {
        id: 'evt_retry_0',
        executionId: 'ex_demo_retry',
        sequence: 0,
        timestamp,
        type: 'input',
        payload: { text: 'Find the current order status.' },
      },
      {
        id: 'evt_retry_1',
        executionId: 'ex_demo_retry',
        sequence: 1,
        timestamp,
        type: 'planning',
        payload: { steps: ['Fetch order record', 'Respond with status'] },
      },
      {
        id: 'evt_retry_2',
        executionId: 'ex_demo_retry',
        sequence: 2,
        timestamp,
        type: 'tool_call',
        payload: { tool: 'fetch_document', attempt: 1, resource: 'order-4821' },
      },
      {
        id: 'evt_retry_3',
        executionId: 'ex_demo_retry',
        sequence: 3,
        timestamp,
        type: 'error',
        payload: { code: 'TOOL_TIMEOUT', retryable: true, attempt: 1 },
      },
      {
        id: 'evt_retry_4',
        executionId: 'ex_demo_retry',
        sequence: 4,
        timestamp,
        type: 'tool_call',
        payload: { tool: 'fetch_document', attempt: 2, resource: 'order-4821' },
      },
      {
        id: 'evt_retry_5',
        executionId: 'ex_demo_retry',
        sequence: 5,
        timestamp,
        type: 'tool_result',
        payload: { orderId: '4821', status: 'in_transit' },
      },
      {
        id: 'evt_retry_6',
        executionId: 'ex_demo_retry',
        sequence: 6,
        timestamp,
        type: 'output',
        payload: { text: 'Order 4821 is currently in transit.' },
      },
    ],
  },
  {
    id: 'approval-regression',
    title: 'Human approval and version regression',
    description:
      'An execution pauses for approval; a candidate agent version is then compared against its baseline.',
    execution: {
      id: 'ex_demo_approval',
      agentVersionId: 'agent_support_v2_1_0',
      status: 'waiting_approval',
      startedAt: timestamp,
      isSimulated: true,
    },
    events: [
      {
        id: 'evt_approval_0',
        executionId: 'ex_demo_approval',
        sequence: 0,
        timestamp,
        type: 'input',
        payload: { text: 'Issue a goodwill credit for this customer.' },
      },
      {
        id: 'evt_approval_1',
        executionId: 'ex_demo_approval',
        sequence: 1,
        timestamp,
        type: 'planning',
        payload: { steps: ['Check account eligibility', 'Request human approval', 'Apply credit'] },
      },
      {
        id: 'evt_approval_2',
        executionId: 'ex_demo_approval',
        sequence: 2,
        timestamp,
        type: 'tool_call',
        payload: { tool: 'calculate_metric', metric: 'account_eligibility' },
      },
      {
        id: 'evt_approval_3',
        executionId: 'ex_demo_approval',
        sequence: 3,
        timestamp,
        type: 'tool_result',
        payload: { eligible: true, maximumCredit: 25 },
      },
      {
        id: 'evt_approval_4',
        executionId: 'ex_demo_approval',
        sequence: 4,
        timestamp,
        type: 'approval_requested',
        payload: { requestedAction: 'issue_credit', amount: 20, currency: 'USD' },
      },
    ],
  },
];
