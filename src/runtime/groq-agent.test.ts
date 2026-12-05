import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SIMULATION_CONFIG } from './contracts';
import { executeGroqAgent } from './groq-agent';

function completion(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Groq agent runtime', () => {
  it('executes model-selected fixture tools and records the final response', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          finishReason: 'tool_calls',
          message: {
            content: null,
            tool_calls: [
              {
                id: 'call-1',
                type: 'function',
                function: {
                  name: 'fetch_document',
                  arguments: JSON.stringify({ documentId: 'policy-v3' }),
                },
              },
            ],
          },
          usage: { promptTokens: 100, completionTokens: 20, totalTokens: 120 },
        }),
      )
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          finishReason: 'stop',
          message: { content: 'Annual plans may qualify for a prorated refund.' },
          usage: { promptTokens: 130, completionTokens: 18, totalTokens: 148 },
        }),
      );
    const events: unknown[] = [];

    const result = await executeGroqAgent({
      input: 'Retrieve the annual subscription policy document.',
      config: { ...DEFAULT_SIMULATION_CONFIG, maxSteps: 4 },
      executionId: 'execution-groq-1',
      signal: new AbortController().signal,
      fetcher,
      now: () => '2026-12-05T00:00:00.000Z',
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(fetcher).toHaveBeenCalledTimes(2);
    const secondRequest = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)) as {
      messages: { role: string; tool_call_id?: string }[];
    };

    expect(secondRequest.messages).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'tool', tool_call_id: 'call-1' })]),
    );
    expect(result).toEqual({
      model: 'test-model',
      usage: { promptTokens: 230, completionTokens: 38, totalTokens: 268 },
      toolCalls: 1,
      steps: 2,
    });
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'tool_call' }),
        expect.objectContaining({
          type: 'tool_result',
          payload: expect.objectContaining({ documentId: 'policy-v3' }),
        }),
        expect.objectContaining({
          type: 'output',
          payload: expect.objectContaining({
            text: 'Annual plans may qualify for a prorated refund.',
          }),
        }),
      ]),
    );
  });

  it('rejects malformed tool arguments before executing a local tool', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      completion({
        model: 'test-model',
        message: {
          content: null,
          tool_calls: [
            {
              id: 'call-1',
              type: 'function',
              function: { name: 'fetch_document', arguments: '{invalid-json' },
            },
          ],
        },
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      }),
    );

    await expect(
      executeGroqAgent({
        input: 'Research the refund policy.',
        config: DEFAULT_SIMULATION_CONFIG,
        executionId: 'execution-groq-2',
        signal: new AbortController().signal,
        fetcher,
        onEvent: async () => undefined,
      }),
    ).rejects.toThrow('Groq returned invalid JSON arguments for fetch_document.');
  });

  it('honours cancellation before making another inference request', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
      controller.abort();
      throw new DOMException('Aborted', 'AbortError');
    });

    await expect(
      executeGroqAgent({
        input: 'Research the refund policy.',
        config: DEFAULT_SIMULATION_CONFIG,
        executionId: 'execution-groq-3',
        signal: controller.signal,
        fetcher,
        onEvent: async () => undefined,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('stops repeated identical tool calls instead of exhausting the step limit', async () => {
    const repeatedToolCall = (id: string) =>
      completion({
        model: 'test-model',
        message: {
          content: null,
          tool_calls: [
            {
              id,
              type: 'function',
              function: {
                name: 'fetch_document',
                arguments: JSON.stringify({ documentId: 'policy-v3' }),
              },
            },
          ],
        },
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(repeatedToolCall('call-1'))
      .mockResolvedValueOnce(repeatedToolCall('call-2'))
      .mockResolvedValueOnce(repeatedToolCall('call-3'));
    const events: { type: string; payload: unknown }[] = [];

    await expect(
      executeGroqAgent({
        input: 'Research the refund policy.',
        config: { ...DEFAULT_SIMULATION_CONFIG, maxSteps: 8 },
        executionId: 'execution-groq-loop-guard',
        signal: new AbortController().signal,
        fetcher,
        onEvent: async (event) => {
          events.push(event);
        },
      }),
    ).rejects.toThrow('Groq repeated fetch_document with identical arguments three times.');

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool_result',
          payload: expect.objectContaining({ error: 'duplicate_tool_call' }),
        }),
      ]),
    );
  });

  it('treats reordered equivalent knowledge searches as duplicates', async () => {
    const searchCall = (id: string, query: string) =>
      completion({
        model: 'test-model',
        message: {
          content: null,
          tool_calls: [
            {
              id,
              type: 'function',
              function: { name: 'search_knowledge_base', arguments: JSON.stringify({ query }) },
            },
          ],
        },
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(searchCall('search-1', 'annual subscription details'))
      .mockResolvedValueOnce(searchCall('search-2', 'details subscription annual'))
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          message: { content: 'The annual subscription refund policy is available.' },
          usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
        }),
      );
    const events: { type: string; payload: unknown }[] = [];

    await executeGroqAgent({
      input: 'Find the annual subscription details.',
      config: { ...DEFAULT_SIMULATION_CONFIG, maxSteps: 4 },
      executionId: 'execution-groq-semantic-search-guard',
      signal: new AbortController().signal,
      fetcher,
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool_result',
          payload: expect.objectContaining({ error: 'duplicate_tool_call' }),
        }),
      ]),
    );
  });
});

describe('Groq approval policy', () => {
  it('does not request approval for refund research or policy analysis', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
      completion({
        model: 'test-model',
        message: { content: 'The annual plan may qualify for a prorated refund.' },
        usage: { promptTokens: 20, completionTokens: 8, totalTokens: 28 },
      }),
    );
    const events: { type: string; payload: unknown }[] = [];

    await executeGroqAgent({
      input: 'Research the refund policy and summarise the relevant evidence.',
      config: DEFAULT_SIMULATION_CONFIG,
      executionId: 'execution-groq-read-only-refund-research',
      signal: new AbortController().signal,
      fetcher,
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(events.some((event) => event.type === 'approval_requested')).toBe(false);
    expect(events.some((event) => event.type === 'output')).toBe(true);
  });

  it('executes metric tool calls against the canonical scenario dataset', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          finishReason: 'tool_calls',
          message: {
            content: null,
            tool_calls: [
              {
                id: 'call-metric',
                type: 'function',
                function: {
                  name: 'calculate_metric',
                  arguments: JSON.stringify({ metric: 'account_eligibility' }),
                },
              },
            ],
          },
          usage: { promptTokens: 80, completionTokens: 12, totalTokens: 92 },
        }),
      )
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          finishReason: 'stop',
          message: { content: 'Account eligibility is 82.22% across the scenario period.' },
          usage: { promptTokens: 120, completionTokens: 14, totalTokens: 134 },
        }),
      );
    const events: { type: string; payload: unknown }[] = [];

    await executeGroqAgent({
      input: 'Calculate account eligibility.',
      config: DEFAULT_SIMULATION_CONFIG,
      executionId: 'execution-groq-metric',
      signal: new AbortController().signal,
      fetcher,
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool_result',
          payload: expect.objectContaining({
            metric: 'account_eligibility',
            value: 82.22,
            numerator: 13_632,
            denominator: 16_580,
            dataset: 'agenttrace-business-scenario-v1',
          }),
        }),
      ]),
    );
  });

  it('pauses for human approval and continues the original Groq conversation', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          finishReason: 'tool_calls',
          message: {
            content: null,
            tool_calls: [
              {
                id: 'approval-call',
                type: 'function',
                function: {
                  name: 'request_human_approval',
                  arguments: JSON.stringify({
                    reason: 'Customer requested a refund.',
                    requestedAction: 'Issue a refund of ₹4,500 to customer CUST-1042.',
                  }),
                },
              },
            ],
          },
          usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
        }),
      )
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          finishReason: 'stop',
          message: { content: 'The refund request was approved and is ready for processing.' },
          usage: { promptTokens: 30, completionTokens: 10, totalTokens: 40 },
        }),
      );
    const requestApproval = vi.fn(async () => true);
    const events: { type: string; payload: unknown }[] = [];

    const result = await executeGroqAgent({
      input: 'Process the requested refund after human approval.',
      config: DEFAULT_SIMULATION_CONFIG,
      executionId: 'execution-groq-approval',
      signal: new AbortController().signal,
      fetcher,
      requestApproval,
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(requestApproval).toHaveBeenCalledWith({
      reason: 'Customer requested a refund.',
      requestedAction: 'Issue a refund of ₹4,500 to customer CUST-1042.',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);

    const resumedRequest = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)) as {
      messages: { role: string; tool_call_id?: string; content?: string }[];
    };

    expect(resumedRequest.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'tool',
          tool_call_id: 'approval-call',
          content: JSON.stringify({ approved: true }),
        }),
      ]),
    );
    expect(result).toMatchObject({ model: 'test-model', toolCalls: 1, steps: 2 });
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool_call',
          payload: expect.objectContaining({ tool: 'request_human_approval' }),
        }),
        expect.objectContaining({
          type: 'tool_result',
          payload: expect.objectContaining({ approved: true, executionMode: 'approval_handoff' }),
        }),
        expect.objectContaining({
          type: 'output',
          payload: expect.objectContaining({
            text: 'The refund request was approved and is ready for processing.',
          }),
        }),
      ]),
    );
  });

  it('does not record a length-truncated provider response as a final output', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      completion({
        model: 'test-model',
        finishReason: 'length',
        message: { content: 'The refund policy states that customers may qualify' },
        usage: { promptTokens: 100, completionTokens: 2_500, totalTokens: 2_600 },
      }),
    );
    const events: { type: string; payload: unknown }[] = [];

    await expect(
      executeGroqAgent({
        input: 'Explain the refund policy.',
        config: DEFAULT_SIMULATION_CONFIG,
        executionId: 'execution-groq-truncated',
        signal: new AbortController().signal,
        fetcher,
        onEvent: async (event) => {
          events.push(event);
        },
      }),
    ).rejects.toThrow('Groq response reached its completion token limit before finishing.');

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'error',
          payload: expect.objectContaining({
            code: 'PROVIDER_OUTPUT_TRUNCATED',
            finishReason: 'length',
          }),
        }),
      ]),
    );
    expect(events.some((event) => event.type === 'output')).toBe(false);
  });

  it('caps total provider HTTP requests at eight including retries', async () => {
    const fetcher = vi.fn<typeof fetch>();

    // Four successful tool-call steps each recover from one transient 503.
    // The next step attempts request nine and must be stopped by the global cap.
    for (let step = 0; step < 4; step += 1) {
      fetcher
        .mockResolvedValueOnce(new Response('temporary failure', { status: 503 }))
        .mockResolvedValueOnce(
          completion({
            model: 'test-model',
            finishReason: 'tool_calls',
            message: {
              content: null,
              tool_calls: [
                {
                  id: `call-budget-${step}`,
                  type: 'function',
                  function: {
                    name: 'fetch_document',
                    arguments: JSON.stringify({ documentId: `policy-v${step + 1}` }),
                  },
                },
              ],
            },
            usage: { promptTokens: 10, completionTokens: 2, totalTokens: 12 },
          }),
        );
    }

    await expect(
      executeGroqAgent({
        input: 'Summarise the annual refund policy.',
        config: {
          ...DEFAULT_SIMULATION_CONFIG,
          behaviour: {
            ...DEFAULT_SIMULATION_CONFIG.behaviour,
            retryPolicy: { maxRetries: 2, baseDelayMs: 0 },
          },
        },
        executionId: 'execution-groq-request-budget',
        signal: new AbortController().signal,
        fetcher,
        onEvent: async () => undefined,
      }),
    ).rejects.toThrow('Groq agent reached the 8-request provider limit.');

    expect(fetcher).toHaveBeenCalledTimes(8);
  });

  it('records provider retry attempts and their successful recovery', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('temporary failure', { status: 503 }))
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          finishReason: 'stop',
          message: { content: 'The annual refund policy is available.' },
          usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
        }),
      );
    const events: { type: string; payload: unknown }[] = [];

    await executeGroqAgent({
      input: 'Summarise the annual refund policy.',
      config: {
        ...DEFAULT_SIMULATION_CONFIG,
        behaviour: {
          ...DEFAULT_SIMULATION_CONFIG.behaviour,
          retryPolicy: { maxRetries: 1, baseDelayMs: 0 },
        },
      },
      executionId: 'execution-groq-retry',
      signal: new AbortController().signal,
      fetcher,
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'error',
          payload: expect.objectContaining({
            code: 'PROVIDER_RETRY',
            outcome: 'retry_scheduled',
            status: 503,
          }),
        }),
        expect.objectContaining({
          type: 'reasoning_summary',
          payload: expect.objectContaining({
            event: 'provider_retry_recovered',
            retryAttempts: 1,
            outcome: 'success',
          }),
        }),
      ]),
    );
  });
});
