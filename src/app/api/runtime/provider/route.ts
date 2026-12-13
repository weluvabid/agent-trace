import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isAllowedGroqScenarioRequest } from '@/runtime/scenario-guard';
import {
  checkGroqProtection,
  getRetryAfterSeconds,
  markGroqUnavailable,
  recordGroqResponse,
} from '@/runtime/groq/protection';

const toolCallSchema = z
  .object({
    id: z.string().min(1).max(256),
    type: z.literal('function'),
    function: z
      .object({
        name: z.string().min(1).max(128),
        arguments: z.string().max(8_000),
      })
      .strict(),
  })
  .strict();

const messageSchemas = [
  z.object({ role: z.literal('system'), content: z.string().min(1).max(20_000) }).strict(),
  z.object({ role: z.literal('user'), content: z.string().min(1).max(20_000) }).strict(),
  z
    .object({
      role: z.literal('assistant'),
      content: z.string().max(20_000).nullable(),
      tool_calls: z.array(toolCallSchema).max(3).optional(),
    })
    .strict(),
  z
    .object({
      role: z.literal('tool'),
      tool_call_id: z.string().min(1).max(256),
      content: z.string().max(20_000),
    })
    .strict(),
] as const;

const requestSchema = z
  .object({
    messages: z.array(z.discriminatedUnion('role', messageSchemas)).min(1).max(64),
  })
  .strict();

const groqTools = [
  {
    type: 'function',
    function: {
      name: 'search_knowledge_base',
      description:
        'Search the local knowledge base using ranked full-text relevance. Results include scope, summary, score and snippet. Search once with a focused query, inspect ranked results, then fetch the most relevant document. Do not repeat equivalent searches.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', minLength: 1, maxLength: 500 } },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_document',
      description:
        'Fetch the full contents and metadata of exactly one document. Respect its scope and exclusions. Unknown IDs return document_not_found.',
      parameters: {
        type: 'object',
        properties: { documentId: { type: 'string', minLength: 1, maxLength: 128 } },
        required: ['documentId'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'request_human_approval',
      description:
        'Pause the current task and request a human decision before a consequential state-changing action, such as issuing a refund or credit. This tool does not perform the action; it records the approval decision and then returns control to the agent.',
      parameters: {
        type: 'object',
        properties: {
          reason: { type: 'string', minLength: 1, maxLength: 500 },
          requestedAction: { type: 'string', minLength: 1, maxLength: 500 },
        },
        required: ['reason', 'requestedAction'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_metric',
      description:
        'Calculate conversion rate or account eligibility from the canonical AgentTrace scenario dataset. Returns the aggregated numerator, denominator, sample count and period.',
      parameters: {
        type: 'object',
        properties: {
          metric: { type: 'string', enum: ['conversion_rate', 'account_eligibility'] },
        },
        required: ['metric'],
        additionalProperties: false,
      },
    },
  },
] as const;

const completionSchema = z.object({
  model: z.string(),
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
          tool_calls: z.array(toolCallSchema).nullable().optional(),
        }),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().int().nonnegative().optional(),
      completion_tokens: z.number().int().nonnegative().optional(),
      total_tokens: z.number().int().nonnegative().optional(),
    })
    .optional(),
});

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid Groq completion request.' }, { status: 400 });
  }

  const [systemMessage, initialUserMessage] = parsed.data.messages;
  const userPrompts = parsed.data.messages
    .filter((message) => message.role === 'user')
    .map((message) => message.content);

  if (
    systemMessage?.role !== 'system' ||
    initialUserMessage?.role !== 'user' ||
    !isAllowedGroqScenarioRequest(systemMessage.content, userPrompts)
  ) {
    return NextResponse.json(
      { error: 'Groq requests must use a predefined AgentTrace scenario.' },
      { status: 400 },
    );
  }

  const apiKey = process.env.GROQ_API_KEY?.trim();
  const model = process.env.GROQ_MODEL?.trim();

  if (!apiKey || !model) {
    return NextResponse.json(
      {
        error: 'Configure GROQ_API_KEY and GROQ_MODEL in .env.local before using Groq.',
        code: 'GROQ_CONFIGURATION_MISSING',
      },
      { status: 503, headers: { 'X-AgentTrace-Error': 'configuration' } },
    );
  }

  try {
    const protection = await checkGroqProtection();

    if (!protection.allowed) {
      return NextResponse.json(
        {
          error: 'Groq is temporarily unavailable due to provider quota protection.',
          code: protection.code,
        },
        {
          status: 429,
          headers: protection.retryAfterSeconds
            ? {
                'Retry-After': String(protection.retryAfterSeconds),
                'X-AgentTrace-Fallback': 'true',
              }
            : { 'X-AgentTrace-Fallback': 'true' },
        },
      );
    }

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: parsed.data.messages,
        tools: groqTools,
        tool_choice: 'auto',
        parallel_tool_calls: false,
        temperature: 0.2,
        max_completion_tokens: 2_500,
      }),
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    });

    await recordGroqResponse(response.headers).catch(() => undefined);
    const body: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const retryAfterSeconds = getRetryAfterSeconds(response.headers, response.status);

      if (response.status === 429 || response.status >= 500) {
        await markGroqUnavailable(`Groq returned HTTP ${response.status}.`, retryAfterSeconds);
      }

      const upstreamMessage =
        typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
      const message =
        typeof upstreamMessage === 'object' &&
        upstreamMessage !== null &&
        'message' in upstreamMessage &&
        typeof upstreamMessage.message === 'string'
          ? upstreamMessage.message.slice(0, 500)
          : `Groq returned HTTP ${response.status}.`;

      return NextResponse.json(
        {
          error: message,
          code: response.status === 429 ? 'GROQ_RATE_LIMITED' : 'GROQ_UPSTREAM_UNAVAILABLE',
        },
        {
          status: response.status === 429 ? 429 : 502,
          headers: { 'Retry-After': String(retryAfterSeconds), 'X-AgentTrace-Fallback': 'true' },
        },
      );
    }

    const completion = completionSchema.safeParse(body);

    if (!completion.success) {
      return NextResponse.json(
        { error: 'Groq returned a response with an unsupported format.' },
        { status: 502 },
      );
    }

    const choice = completion.data.choices[0];

    return NextResponse.json({
      model: completion.data.model,
      message: choice.message,
      finishReason: choice.finish_reason ?? null,
      usage: {
        promptTokens: completion.data.usage?.prompt_tokens ?? 0,
        completionTokens: completion.data.usage?.completion_tokens ?? 0,
        totalTokens: completion.data.usage?.total_tokens ?? 0,
      },
    });
  } catch (error) {
    const message =
      error instanceof DOMException && error.name === 'TimeoutError'
        ? 'Groq request timed out after 30 seconds.'
        : 'Unable to reach Groq. Check the connection and try again.';

    await markGroqUnavailable(message, 30).catch(() => undefined);

    return NextResponse.json(
      { error: message, code: 'GROQ_NETWORK_UNAVAILABLE' },
      { status: 502, headers: { 'Retry-After': '30', 'X-AgentTrace-Fallback': 'true' } },
    );
  }
}

export async function GET() {
  const configured = Boolean(process.env.GROQ_API_KEY?.trim() && process.env.GROQ_MODEL?.trim());

  return NextResponse.json({
    provider: 'groq',
    configured,
    model: process.env.GROQ_MODEL?.trim() || null,
  });
}
