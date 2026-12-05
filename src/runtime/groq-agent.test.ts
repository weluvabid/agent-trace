import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SIMULATION_CONFIG } from './contracts';
import { executeGroqAgent } from './groq-agent';

function completion(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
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
      requestApproval: async () => true,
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
      requestApproval: async () => true,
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

describe('Groq human approval', () => {
  it('pauses for an approval decision and records the resolution result', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          message: {
            content: null,
            tool_calls: [
              {
                id: 'approval-call',
                type: 'function',
                function: {
                  name: 'request_human_approval',
                  arguments: JSON.stringify({
                    reason: 'Refund requested',
                    requestedAction: 'Issue a credit',
                  }),
                },
              },
            ],
          },
          usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
        }),
      )
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          message: { content: 'The request was approved and the refund can proceed.' },
          usage: { promptTokens: 20, completionTokens: 8, totalTokens: 28 },
        }),
      );
    const events: { type: string; payload: unknown }[] = [];
    const requestApproval = vi.fn(async () => true);

    await executeGroqAgent({
      input: 'Review this refund and request approval before issuing credit.',
      config: { ...DEFAULT_SIMULATION_CONFIG, maxSteps: 4 },
      executionId: 'execution-groq-approval',
      signal: new AbortController().signal,
      fetcher,
      requestApproval,
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(requestApproval).toHaveBeenCalledWith({
      reason: 'Refund requested',
      requestedAction: 'Issue a credit',
    });
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'tool_call' }),
        expect.objectContaining({
          type: 'tool_result',
          payload: expect.objectContaining({ approved: true }),
        }),
      ]),
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('enforces human approval when a refund task skips the approval tool', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          message: {
            content: null,
            tool_calls: [
              {
                id: 'search-call',
                type: 'function',
                function: {
                  name: 'search_knowledge_base',
                  arguments: JSON.stringify({ query: 'annual refund policy' }),
                },
              },
              {
                id: 'document-call',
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
          message: { content: 'The annual plan may qualify for a prorated refund.' },
          usage: { promptTokens: 130, completionTokens: 18, totalTokens: 148 },
        }),
      )
      .mockResolvedValueOnce(
        completion({
          model: 'test-model',
          message: { content: 'The policy was reviewed and the approval decision was recorded.' },
          usage: { promptTokens: 160, completionTokens: 22, totalTokens: 182 },
        }),
      );
    const events: { type: string; payload: unknown }[] = [];
    const requestApproval = vi.fn(async () => true);

    const result = await executeGroqAgent({
      input: 'Review the refund request and determine whether a credit can be issued.',
      config: { ...DEFAULT_SIMULATION_CONFIG, maxSteps: 5 },
      executionId: 'execution-groq-policy-approval',
      signal: new AbortController().signal,
      fetcher,
      requestApproval,
      onEvent: async (event) => {
        events.push(event);
      },
    });

    expect(requestApproval).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool_call',
          payload: expect.objectContaining({
            tool: 'request_human_approval',
            executionMode: 'runtime_policy',
          }),
        }),
        expect.objectContaining({
          type: 'tool_result',
          payload: expect.objectContaining({ approved: true }),
        }),
        expect.objectContaining({
          type: 'output',
          payload: expect.objectContaining({
            text: 'The policy was reviewed and the approval decision was recorded.',
          }),
        }),
      ]),
    );
    expect(result.toolCalls).toBe(3);
  });
});
