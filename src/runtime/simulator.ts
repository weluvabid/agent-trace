import type { Execution, TraceEvent, ExecutionStatus } from '../domain/model';
import { SeededRandom } from './random';
import { LocalSimulationDecisionProvider } from './provider';
import { executeSimulatedTool, TOOL_NAMES } from './tools';
import type { ToolName } from './tools';
import { DEFAULT_SIMULATION_CONFIG, validateSimulationConfig } from './contracts';
import type { SimulationConfig, SimulationRecord } from './contracts';

export const SIMULATION_ALGORITHM_VERSION = '1.1.0';

function hashConfig(config: SimulationConfig): string {
  const input = JSON.stringify({ algorithmVersion: SIMULATION_ALGORITHM_VERSION, config });
  let hash = 2166136261;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(16).padStart(8, '0');
}

function createEvent(
  executionId: string,
  sequence: number,
  type: TraceEvent['type'],
  payload: unknown,
  timestamp: string,
): TraceEvent {
  return {
    id: `${executionId}:evt:${sequence}`,
    executionId,
    sequence,
    timestamp,
    type,
    payload,
  };
}

export function simulateExecution(
  input: string,
  config: SimulationConfig = DEFAULT_SIMULATION_CONFIG,
  executionIndex = 0,
  executionIdOverride?: string,
): SimulationRecord {
  validateSimulationConfig(config);

  if (!input.trim()) {
    throw new Error('Execution input cannot be empty.');
  }

  const random = new SeededRandom((config.seed + executionIndex * 0x9e3779b1) >>> 0);
  const executionId =
    executionIdOverride ??
    `ex_${config.seed.toString(36)}_${executionIndex.toString(36)}_${random.integer(1000, 9999).toString(36)}`;
  const startedAtMs = Date.now();
  const events: TraceEvent[] = [];
  let sequence = 0;
  let status: ExecutionStatus = 'running';
  let logicalTime = startedAtMs;
  const append = (type: TraceEvent['type'], payload: unknown, durationMs?: number) => {
    const timestamp = new Date(logicalTime).toISOString();
    const event = createEvent(executionId, sequence++, type, payload, timestamp);

    events.push(durationMs === undefined ? event : { ...event, durationMs });
  };

  const decisionProvider = new LocalSimulationDecisionProvider();
  const tools = TOOL_NAMES;
  let degraded = random.bernoulli(config.behaviour.environmentDegradationProbability);

  append('input', { text: input, source: 'local_simulation' });
  append('planning', {
    strategy: 'evidence_then_synthesis',
    environment: degraded ? 'degraded' : 'healthy',
    maxSteps: config.maxSteps,
  });

  const requiresApproval = random.bernoulli(config.behaviour.approvalProbability);
  const selectedActions: { tool: ToolName; arguments: Readonly<Record<string, unknown>> }[] = [];
  let completedTools: string[] = [];

  for (let step = 0; step < Math.min(config.maxSteps, tools.length); step += 1) {
    const decision = decisionProvider.decide({
      input,
      availableTools: tools,
      completedTools,
      step,
    });

    if (decision.type !== 'tool_call') break;

    selectedActions.push({ tool: decision.tool, arguments: decision.arguments });
    completedTools = [...completedTools, decision.tool];
  }

  let recoveredFailures = 0;
  let completedToolCalls = 0;
  const evidence: string[] = [];
  let metricSummary: string | undefined;

  for (const action of selectedActions) {
    const { tool } = action;

    if (events.length >= config.maxSteps - 3) {
      break;
    }

    let attempt = 0;
    let succeeded = false;

    while (attempt <= config.behaviour.retryPolicy.maxRetries && !succeeded) {
      attempt += 1;
      const latency =
        random.logNormal(config.behaviour.meanToolLatencyMs, config.behaviour.latencySigma) *
        (degraded ? 2.5 : 1);

      append(
        'tool_call',
        { tool, arguments: action.arguments, attempt, provider: 'local_simulation' },
        latency,
      );
      logicalTime += latency;
      const failureProbability = Math.min(
        1,
        config.behaviour.toolFailureProbability * (degraded ? 2.5 : 1),
      );

      if (random.bernoulli(failureProbability)) {
        append('error', {
          code: 'SIMULATED_TOOL_FAILURE',
          retryable: attempt <= config.behaviour.retryPolicy.maxRetries,
          attempt,
          tool,
        });

        if (attempt <= config.behaviour.retryPolicy.maxRetries) {
          recoveredFailures += 1;
          logicalTime += config.behaviour.retryPolicy.baseDelayMs * 2 ** (attempt - 1);
        }
      } else {
        succeeded = true;
        completedToolCalls += 1;
        const result = executeSimulatedTool(tool, action.arguments, random);

        append('tool_result', result.output);

        if ('content' in result.output && typeof result.output.content === 'string') {
          evidence.push(result.output.content);
        }

        if ('value' in result.output && typeof result.output.value === 'number') {
          const metricLabel =
            result.output.metric === 'account_eligibility'
              ? 'account eligibility rate'
              : 'conversion rate';
          const numerator = Number(result.output.numerator);
          const denominator = Number(result.output.denominator);
          const sampleSize = Number(result.output.sampleSize);
          const periodStart = String(result.output.periodStart);
          const periodEnd = String(result.output.periodEnd);

          metricSummary =
            `${metricLabel} is ${result.output.value}% (${numerator}/${denominator}) ` +
            `across ${sampleSize} weekly observations from ${periodStart} to ${periodEnd}`;
          evidence.push(metricSummary);
        }
      }

      // A degraded provider tends to remain degraded; recovery and new degradation are Markov transitions.
      degraded = degraded
        ? !random.bernoulli(0.25)
        : random.bernoulli(config.behaviour.environmentDegradationProbability);
    }

    if (!succeeded) {
      status = 'failed';
      break;
    }
  }

  if (status === 'running' && requiresApproval) {
    status = 'waiting_approval';
    append('approval_requested', {
      requestedAction: 'apply_recommended_action',
      reason: 'The simulated policy requires human review before a consequential action.',
      approvalId: `${executionId}:approval:1`,
    });
  } else if (status === 'running') {
    append('reasoning_summary', {
      decision: 'sufficient_evidence',
      evidenceCount: completedToolCalls,
      evidence,
      retryRecoveries: recoveredFailures,
    });
    const output = metricSummary
      ? `The ${metricSummary}.`
      : input.toLowerCase().includes('order')
        ? 'The order is in transit. The latest carrier handoff confirms movement through the delivery network.'
        : 'The retrieved policy indicates that annual plans may qualify for a prorated refund, subject to the published eligibility conditions.';

    append('output', {
      text: output,
      evidence,
      qualityScore: Number((0.78 + random.next() * 0.21).toFixed(3)),
    });
    status = 'completed';
  } else {
    append('error', { code: 'RETRY_BUDGET_EXHAUSTED', recovered: false });
  }

  const completedAt =
    status === 'waiting_approval' ? undefined : new Date(logicalTime).toISOString();
  const execution: Execution = {
    id: executionId,
    agentVersionId: 'agent_local_simulation_v1_1',
    status,
    startedAt: new Date(startedAtMs).toISOString(),
    ...(completedAt ? { completedAt } : {}),
    isSimulated: true,
  };

  return {
    execution,
    events,
    seed: config.seed,
    algorithmVersion: SIMULATION_ALGORITHM_VERSION,
    configHash: hashConfig(config),
  };
}
