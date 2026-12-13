import { describe, expect, it, vi } from 'vitest';
import { fetchGroqWithRetry } from './groq-transport';

describe('Groq transport', () => {
  it('does not retry missing-configuration responses', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'Configure GROQ_API_KEY and GROQ_MODEL in .env.local before using Groq.',
          code: 'GROQ_CONFIGURATION_MISSING',
        }),
        { status: 503, headers: { 'X-AgentTrace-Error': 'configuration' } },
      ),
    );
    const onRetryEvent = vi.fn(async () => undefined);
    const consumeProviderRequest = vi.fn();

    const result = await fetchGroqWithRetry(
      fetcher,
      {},
      new AbortController().signal,
      2,
      onRetryEvent,
      consumeProviderRequest,
    );

    expect(result.response.status).toBe(503);
    expect(result.retryAttempts).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(onRetryEvent).not.toHaveBeenCalled();
    expect(consumeProviderRequest).toHaveBeenCalledTimes(1);
  });
});
