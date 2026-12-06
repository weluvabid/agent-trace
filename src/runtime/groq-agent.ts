import type { Execution, TraceEvent } from '../domain/model';
import { SeededRandom } from './random';
import type { SimulationConfig } from './contracts';
import { executeSimulatedTool } from './tools';
import { GROQ_SYSTEM_PROMPT } from './instructions';
import { fetchGroqWithRetry, GroqProviderUnavailableError } from './groq-transport';
import {
  isCompletionResponse,
  isRecord,
  normalizeSearchQuery,
  stableStringify,
} from './groq-protocol';

export { GroqProviderUnavailableError };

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
  readonly requestApproval?: (details: {
    reason: string;
    requestedAction: string;
  }) => Promise<boolean>;
  readonly fetcher?: typeof fetch;
  readonly now?: () => string;
}

export const GROQ_INSTRUCTION_VERSION = 'agenttrace-scenario-bound-v4';

function hashConfig(config: SimulationConfig): string {
  const input = JSON.stringify({
    provider: 'groq',
    config,
    promptVersion: 'agenttrace-scenario-catalog-v1',
    instructionVersion: GROQ_INSTRUCTION_VERSION,
    toolDefinitionVersion: 'scenario-tools-v1',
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
      promptVersion: 'agenttrace-scenario-catalog-v1',
      instructionVersion: GROQ_INSTRUCTION_VERSION,
      toolDefinitionVersion: 'scenario-tools-v1',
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
    { role: 'system', content: GROQ_SYSTEM_PROMPT },
    { role: 'user', content: options.input },
  ];
  const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  let sequence = 0;
  let toolCalls = 0;
  let providerRequests = 0;
  const toolCallFingerprints = new Map<string, number>();
  let knowledgeSearches = 0;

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
    const { response, retryAttempts } = await fetchGroqWithRetry(
      fetcher,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages }),
        cache: 'no-store',
        signal: options.signal,
      },
      options.signal,
      options.config.behaviour.retryPolicy.maxRetries,
      async (retryEvent) => emit('error', retryEvent),
      () => {
        if (providerRequests >= maxSteps) {
          throw new Error(`Groq agent reached the ${maxSteps}-request provider limit.`);
        }

        providerRequests += 1;
      },
    );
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

      if (response.status === 429 || response.headers.get('x-agenttrace-fallback') === 'true') {
        throw new GroqProviderUnavailableError(message);
      }

      throw new Error(message);
    }

    if (!isCompletionResponse(body)) {
      throw new Error('The Groq route returned an invalid completion response.');
    }

    const model = body.model;

    usage.promptTokens += body.usage.promptTokens;
    usage.completionTokens += body.usage.completionTokens;
    usage.totalTokens += body.usage.totalTokens;

    if (body.finishReason === 'length') {
      await emit('error', {
        code: 'PROVIDER_OUTPUT_TRUNCATED',
        retryable: false,
        finishReason: body.finishReason,
        usage: { ...usage },
      });
      throw new Error('Groq response reached its completion token limit before finishing.');
    }

    if (retryAttempts > 0) {
      await emit('reasoning_summary', {
        provider: 'groq',
        event: 'provider_retry_recovered',
        retryAttempts,
        outcome: 'success',
      });
    }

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

        const fingerprint =
          call.function.name === 'search_knowledge_base' && typeof args.query === 'string'
            ? `search_knowledge_base:${normalizeSearchQuery(args.query)}`
            : `${call.function.name}:${stableStringify(args)}`;
        const repeatedCalls = toolCallFingerprints.get(fingerprint) ?? 0;

        toolCallFingerprints.set(fingerprint, repeatedCalls + 1);

        await emit('tool_call', {
          tool: call.function.name,
          arguments: args,
          provider: 'groq',
          executionMode:
            call.function.name === 'request_human_approval' ? 'approval_handoff' : 'local_fixture',
          toolCallId: call.id,
          step,
          decisionLatencyMs: durationMs,
          finishReason: body.finishReason ?? null,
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

        if (call.function.name === 'search_knowledge_base') {
          knowledgeSearches += 1;

          if (knowledgeSearches > 2) {
            const searchLimitResult = {
              tool: call.function.name,
              error: 'search_budget_exhausted',
              message:
                'The knowledge-base search budget is exhausted. Use the evidence already retrieved or explain what is missing.',
            };

            toolCalls += 1;
            await emit('tool_result', {
              ...searchLimitResult,
              provider: 'groq',
              executionMode: 'runtime_guard',
              toolCallId: call.id,
            });
            messages.push({
              role: 'tool',
              tool_call_id: call.id,
              content: JSON.stringify(searchLimitResult),
            });
            continue;
          }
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

        toolCalls += 1;
        await emit('tool_result', {
          ...result.output,
          provider: 'groq',
          executionMode:
            call.function.name === 'request_human_approval' ? 'approval_handoff' : 'local_fixture',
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

    await emit('reasoning_summary', {
      provider: 'groq',
      model,
      toolCalls,
      steps: step + 1,
      finishReason: body.finishReason ?? null,
      generationLatencyMs: durationMs,
      usage: { ...usage },
    });
    await emit('output', {
      text: output,
      finishReason: body.finishReason ?? null,
      provider: 'groq',
      model,
      generationLatencyMs: durationMs,
      usage: { ...usage },
    });

    return { model, usage, toolCalls, steps: step + 1 };
  }

  throw new Error(`Groq agent reached the ${maxSteps}-step tool-call limit.`);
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

  if (!requestApproval) {
    throw new Error('Human approval is unavailable in this runtime.');
  }

  const approved = await requestApproval({
    reason: args.reason,
    requestedAction: args.requestedAction,
  });

  return { tool: 'request_human_approval', output: { approved } };
}
