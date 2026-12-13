export class GroqProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GroqProviderUnavailableError';
  }
}

export async function fetchGroqWithRetry(
  fetcher: typeof fetch,
  init: RequestInit,
  signal: AbortSignal,
  configuredRetries: number,
  onRetryEvent: (event: Readonly<Record<string, unknown>>) => Promise<void>,
  consumeProviderRequest: () => void,
): Promise<{ readonly response: Response; readonly retryAttempts: number }> {
  const maxRetries = Math.min(configuredRetries, 2);
  let retryAttempts = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (signal.aborted) throw new DOMException('Execution cancelled.', 'AbortError');

    let response: Response;

    consumeProviderRequest();

    try {
      response = await fetcher('/api/runtime/provider', init);
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        throw error;
      }

      const exhausted = attempt === maxRetries;
      const delayMs = exhausted ? 0 : Math.min(250 * 2 ** attempt, 2_000);

      retryAttempts += 1;
      await onRetryEvent({
        code: exhausted ? 'PROVIDER_RETRY_EXHAUSTED' : 'PROVIDER_RETRY',
        source: 'provider_retry',
        outcome: exhausted ? 'failed' : 'retry_scheduled',
        retryable: !exhausted,
        attempt: attempt + 1,
        maxAttempts: maxRetries + 1,
        reason: error instanceof Error ? error.message : 'Network request failed.',
        delayMs,
      });

      if (exhausted) {
        throw new GroqProviderUnavailableError(
          error instanceof Error ? error.message : 'Unable to reach Groq.',
        );
      }

      await abortableDelay(delayMs, signal);
      continue;
    }

    if (
      response.headers.get('x-agenttrace-error') === 'configuration' ||
      response.status === 429 ||
      response.headers.get('x-agenttrace-fallback') === 'true' ||
      response.status < 500
    ) {
      return { response, retryAttempts };
    }

    const exhausted = attempt === maxRetries;
    const retryAfter = Number(response.headers.get('retry-after'));
    const delayMs = exhausted
      ? 0
      : Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1_000, 5_000)
        : Math.min(250 * 2 ** attempt, 2_000);

    retryAttempts += 1;
    await onRetryEvent({
      code: exhausted ? 'PROVIDER_RETRY_EXHAUSTED' : 'PROVIDER_RETRY',
      source: 'provider_retry',
      outcome: exhausted ? 'failed' : 'retry_scheduled',
      retryable: !exhausted,
      attempt: attempt + 1,
      maxAttempts: maxRetries + 1,
      status: response.status,
      delayMs,
    });

    if (exhausted) return { response, retryAttempts };

    await abortableDelay(delayMs, signal);
  }

  throw new Error('Groq request exhausted its retry budget.');
}

function abortableDelay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Execution cancelled.', 'AbortError'));

      return;
    }

    const timeout = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);
    const onAbort = (): void => {
      clearTimeout(timeout);
      reject(new DOMException('Execution cancelled.', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });
  });
}
