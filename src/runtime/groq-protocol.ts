export interface GroqCompletionResponse {
  readonly model: string;
  readonly finishReason?: string | null;
  readonly message: {
    readonly content?: string | null;
    readonly tool_calls?:
      | readonly {
          readonly id: string;
          readonly type: 'function';
          readonly function: { readonly name: string; readonly arguments: string };
        }[]
      | null;
  };
  readonly usage: {
    readonly promptTokens: number;
    readonly completionTokens: number;
    readonly totalTokens: number;
  };
}

export function normalizeSearchQuery(query: string): string {
  const ignored = new Set([
    'about',
    'after',
    'before',
    'from',
    'into',
    'that',
    'this',
    'with',
    'what',
    'when',
    'where',
    'which',
    'would',
    'could',
    'should',
    'please',
    'find',
    'search',
    'look',
  ]);

  return [...new Set(query.toLowerCase().match(/[a-z0-9]+/g) ?? [])]
    .filter((term) => term.length > 2 && !ignored.has(term))
    .sort()
    .join(' ');
}

export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;

  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value) ?? 'null';
}

export function isCompletionResponse(value: unknown): value is GroqCompletionResponse {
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
    (candidate.finishReason === undefined ||
      candidate.finishReason === null ||
      typeof candidate.finishReason === 'string') &&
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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
