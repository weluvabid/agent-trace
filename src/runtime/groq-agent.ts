import type { Execution, TraceEvent } from '../domain/model';
import { SeededRandom } from './random';
import type { SimulationConfig } from './contracts';
import { executeSimulatedTool } from './tools';

interface GroqToolCall {
  readonly id: string;
  readonly type: 'function';
  readonly function: { readonly name: string; readonly arguments: string };
}

interface GroqMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string | null;
  readonly tool_calls?: readonly GroqToolCall[] | null;
  readonly tool_call_id?: string;
}

interface GroqCompletionResponse {
  readonly model: string;
  readonly message: {
    readonly content?: string | null;
    readonly tool_calls?: readonly GroqToolCall[] | null;
  };
  readonly usage: {
    readonly promptTokens: number;
    readonly completionTokens: number;
    readonly totalTokens: number;
  };
}

export interface GroqUsage {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
}

export interface GroqAgentResult {
  readonly model: string;
  readonly usage: GroqUsage;
  readonly toolCalls: number;
  readonly steps: number;
}

export interface GroqAgentOptions {
  readonly input: string;
  readonly config: SimulationConfig;
  readonly executionId: string;
  readonly signal: AbortSignal;
  readonly onEvent: (event: TraceEvent) => Promise<void>;
  readonly fetcher?: typeof fetch;
  readonly now?: () => string;
  readonly requestApproval?: (details: {
    reason: string;
    requestedAction: string;
  }) => Promise<boolean>;
}

const SYSTEM_PROMPT = [
  'You are AgentTrace, a task-oriented research agent.',
  'Use the available tools to retrieve evidence before answering when relevant.',
  'The tools access local demonstration fixtures, not external systems.',
  'Do not claim to perform actions that are not exposed as tools.',
  'For any refund, reimbursement, or credit-related task, you MUST call request_human_approval after retrieving relevant evidence and before producing a final answer. Do not treat explaining policy as authorization to issue a refund; the approval request is a required control step for this demonstration workflow.',
  'Never skip the approval request because you believe the answer is informational or because no external credit tool is available.',
  'Do not repeat a tool call with the same arguments. Use the result already returned. If a tool reports an error or missing document, explain the limitation or choose a different relevant document instead of retrying the same call.',
  'Base the final answer only on the task and tool results. State uncertainty when evidence is insufficient.',
  'When you have enough evidence and completed any required approval step, respond with a concise final answer.',
].join(' ');

function hashConfig(config: SimulationConfig): string {
  const input = JSON.stringify({
    provider: 'groq',
    config,
    promptVersion: 'refund-research-v1',
    toolDefinitionVersion: 'local-tools-v2',
  });
  let hash = 2166136261;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createGroqExecution(
  executionId: string,
  config: SimulationConfig,
  startedAt: string,
): {
  readonly execution: Execution;
  readonly seed: number;
  readonly algorithmVersion: string;
  readonly configHash: string;
} {
  return {
    execution: {
      id: executionId,
      agentVersionId: `agent_groq_${hashConfig(config)}`,
      status: 'running',
      startedAt,
      isSimulated: false,
      provider: 'groq',
      promptVersion: 'refund-research-v1',
      toolDefinitionVersion: 'local-tools-v2',
      providerConfigHash: hashConfig(config),
    },
    seed: config.seed,
    algorithmVersion: 'groq-agent-v1',
    configHash: hashConfig(config),
  };
}

export async function executeGroqAgent(options: GroqAgentOptions): Promise<GroqAgentResult> {
  if (!options.input.trim()) throw new Error('Execution input cannot be empty.');

  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date().toISOString());
  const random = new SeededRandom(options.config.seed);
  const messages: GroqMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: options.input },
  ];
  const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  let sequence = 0;
  let toolCalls = 0;
  let approvalRequested = false;
  const toolCallFingerprints = new Map<string, number>();

  const emit = async (
    type: TraceEvent['type'],
    payload: unknown,
    durationMs?: number,
  ): Promise<void> => {
    const event: TraceEvent = {
      id: `${options.executionId}:evt:${sequence}`,
      executionId: options.executionId,
      sequence,
      timestamp: now(),
      type,
      payload,
      ...(durationMs === undefined ? {} : { durationMs }),
    };

    sequence += 1;
    await options.onEvent(event);
  };

  await emit('input', { text: options.input, source: 'groq' });
  await emit('planning', {
    strategy: 'model_selected_tools',
    provider: 'groq',
    maxSteps: Math.min(options.config.maxSteps, 8),
  });

  const maxSteps = Math.min(options.config.maxSteps, 8);

  for (let step = 0; step < maxSteps; step += 1) {
    if (options.signal.aborted) throw new DOMException('Execution cancelled.', 'AbortError');

    const startedAt = Date.now();
    const response = await fetcher('/api/runtime/provider', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      cache: 'no-store',
      signal: options.signal,
    });
    const durationMs = Date.now() - startedAt;
    const body: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const message =
        typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof body.error === 'string'
          ? body.error
          : `Groq request failed with HTTP ${response.status}.`;

      throw new Error(message);
    }

    if (!isCompletionResponse(body)) {
      throw new Error('The Groq route returned an invalid completion response.');
    }

    const model = body.model;

    usage.promptTokens += body.usage.promptTokens;
    usage.completionTokens += body.usage.completionTokens;
    usage.totalTokens += body.usage.totalTokens;

    const assistantMessage: GroqMessage = {
      role: 'assistant',
      content: body.message.content ?? null,
      ...(body.message.tool_calls ? { tool_calls: body.message.tool_calls } : {}),
    };

    messages.push(assistantMessage);

    const calls = body.message.tool_calls ?? [];

    if (calls.length > 0) {
      for (const call of calls) {
        if (options.signal.aborted) throw new DOMException('Execution cancelled.', 'AbortError');

        let args: unknown;

        try {
          args = JSON.parse(call.function.arguments);
        } catch {
          throw new Error(`Groq returned invalid JSON arguments for ${call.function.name}.`);
        }

        if (!isRecord(args)) {
          throw new Error(`Groq returned invalid arguments for ${call.function.name}.`);
        }

        const fingerprint = `${call.function.name}:${stableStringify(args)}`;
        const repeatedCalls = toolCallFingerprints.get(fingerprint) ?? 0;

        toolCallFingerprints.set(fingerprint, repeatedCalls + 1);

        await emit('tool_call', {
          tool: call.function.name,
          arguments: args,
          provider: 'groq',
          executionMode: 'local_fixture',
          toolCallId: call.id,
          step,
          decisionLatencyMs: durationMs,
        });

        if (repeatedCalls >= 1) {
          if (repeatedCalls >= 2) {
            throw new Error(
              `Groq repeated ${call.function.name} with identical arguments three times.`,
            );
          }

          const duplicateResult = {
            tool: call.function.name,
            error: 'duplicate_tool_call',
            message:
              'This exact tool call was already executed. Use its previous result instead of repeating it.',
          };

          toolCalls += 1;
          await emit('tool_result', {
            ...duplicateResult,
            provider: 'groq',
            executionMode: 'runtime_guard',
            toolCallId: call.id,
          });
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(duplicateResult),
          });
          continue;
        }

        const result =
          call.function.name === 'request_human_approval'
            ? await requestHumanApproval(args, options.requestApproval)
            : executeSimulatedTool(call.function.name, args, random);

        if (
          call.function.name === 'fetch_document' &&
          result.output.documentId !== args.documentId
        ) {
          throw new Error(
            'Document retrieval integrity error: returned document ID does not match the requested ID.',
          );
        }

        if (call.function.name === 'request_human_approval') approvalRequested = true;

        toolCalls += 1;
        await emit('tool_result', {
          ...result.output,
          provider: 'groq',
          executionMode: 'local_fixture',
          toolCallId: call.id,
        });
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(result.output),
        });
      }

      continue;
    }

    const output = body.message.content?.trim();

    if (!output) throw new Error('Groq returned neither a final answer nor a tool call.');

    const requiresApproval = /\b(refund|reimburse(?:ment)?|credit)\b/i.test(options.input);
    const hasRetrievedEvidence = messages.some(
      (message) => message.role === 'tool' && message.tool_call_id !== undefined,
    );

    // Enforce the demo's human-approval policy even when the model skips the
    // approval tool and attempts to answer immediately after retrieving evidence.
    if (requiresApproval && hasRetrievedEvidence && !approvalRequested) {
      const approvalCall: GroqToolCall = {
        id: `runtime-approval-${options.executionId}`,
        type: 'function',
        function: {
          name: 'request_human_approval',
          arguments: JSON.stringify({
            reason: 'A refund or credit-related task requires human authorization.',
            requestedAction: 'Review and authorize the proposed refund or credit action.',
          }),
        },
      };

      messages.pop();
      messages.push({ role: 'assistant', content: null, tool_calls: [approvalCall] });
      await emit('tool_call', {
        tool: 'request_human_approval',
        arguments: JSON.parse(approvalCall.function.arguments),
        provider: 'groq',
        executionMode: 'runtime_policy',
        toolCallId: approvalCall.id,
        step,
        decisionLatencyMs: 0,
      });

      const approvalResult = await requestHumanApproval(
        JSON.parse(approvalCall.function.arguments) as Record<string, unknown>,
        options.requestApproval,
      );

      approvalRequested = true;
      toolCalls += 1;
      await emit('tool_result', {
        ...approvalResult.output,
        provider: 'groq',
        executionMode: 'runtime_policy',
        toolCallId: approvalCall.id,
      });
      messages.push({
        role: 'tool',
        tool_call_id: approvalCall.id,
        content: JSON.stringify(approvalResult.output),
      });
      continue;
    }

    await emit('reasoning_summary', {
      provider: 'groq',
      model,
      toolCalls,
      steps: step + 1,
      generationLatencyMs: durationMs,
      usage: { ...usage },
    });
    await emit('output', {
      text: output,
      provider: 'groq',
      model,
      generationLatencyMs: durationMs,
      usage: { ...usage },
    });

    return { model, usage, toolCalls, steps: step + 1 };
  }

  throw new Error(`Groq agent reached the ${maxSteps}-step tool-call limit.`);
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;

  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value) ?? 'null';
}

function isCompletionResponse(value: unknown): value is GroqCompletionResponse {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Record<string, unknown>;

  if (
    typeof candidate.model !== 'string' ||
    typeof candidate.message !== 'object' ||
    candidate.message === null
  ) {
    return false;
  }

  const message = candidate.message as Record<string, unknown>;
  const usage = candidate.usage as Record<string, unknown> | undefined;

  return (
    (message.content === undefined ||
      message.content === null ||
      typeof message.content === 'string') &&
    (message.tool_calls === undefined ||
      message.tool_calls === null ||
      Array.isArray(message.tool_calls)) &&
    typeof usage === 'object' &&
    usage !== null &&
    typeof usage.promptTokens === 'number' &&
    typeof usage.completionTokens === 'number' &&
    typeof usage.totalTokens === 'number'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function requestHumanApproval(
  args: Record<string, unknown>,
  requestApproval: GroqAgentOptions['requestApproval'],
): Promise<{ readonly tool: string; readonly output: Readonly<Record<string, unknown>> }> {
  if (
    typeof args.reason !== 'string' ||
    !args.reason.trim() ||
    args.reason.length > 500 ||
    typeof args.requestedAction !== 'string' ||
    !args.requestedAction.trim() ||
    args.requestedAction.length > 500 ||
    Object.keys(args).some((key) => key !== 'reason' && key !== 'requestedAction')
  ) {
    throw new Error('Groq returned invalid arguments for request_human_approval.');
  }

  if (!requestApproval) throw new Error('Human approval is unavailable in this runtime.');

  return {
    tool: 'request_human_approval',
    output: {
      approved: await requestApproval({
        reason: args.reason,
        requestedAction: args.requestedAction,
      }),
    },
  };
}
