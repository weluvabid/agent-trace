import { z } from 'zod';
import type { SeededRandom } from './random';

export const TOOL_NAMES = ['search_knowledge_base', 'fetch_document', 'calculate_metric'] as const;

export type ToolName = (typeof TOOL_NAMES)[number];
export type ToolArguments = Readonly<Record<string, unknown>>;

export interface ToolResult {
  readonly tool: ToolName;
  readonly output: Readonly<Record<string, unknown>>;
}

const argumentSchemas: Readonly<Record<ToolName, z.ZodType>> = {
  search_knowledge_base: z.object({ query: z.string().min(1).max(500) }).strict(),
  fetch_document: z.object({ documentId: z.string().min(1).max(128) }).strict(),
  calculate_metric: z
    .object({ metric: z.enum(['conversion_rate', 'account_eligibility']) })
    .strict(),
};

const documents = {
  'policy-v3': {
    title: 'Annual subscription refund policy',
    snippet: 'Annual plans may qualify for a prorated refund when cancelled before renewal.',
    content:
      'Annual plans may qualify for a prorated refund when cancelled before the renewal date. The eligible refund is calculated from the unused portion of the subscription term.',
  },
  'support-guide-v2': {
    title: 'Order and support guide',
    snippet: 'Orders are considered in transit after carrier handoff is complete.',
    content:
      'An order is considered in transit when carrier handoff is complete. Customers should contact support with their order ID when tracking information is unavailable.',
  },
} as const;

const implementations: Readonly<
  Record<ToolName, (args: ToolArguments, random: SeededRandom) => Readonly<Record<string, unknown>>>
> = {
  search_knowledge_base: (args) => {
    const query = String(args.query).toLowerCase();
    const matches = Object.entries(documents).filter(([id, document]) =>
      `${id} ${document.title} ${document.snippet} ${document.content}`
        .toLowerCase()
        .split(/\W+/)
        .some((term) => term.length > 3 && query.includes(term)),
    );
    const selected = matches.length > 0 ? matches : Object.entries(documents);

    return {
      matches: selected.length,
      documents: selected.map(([id, document]) => ({
        documentId: id,
        title: document.title,
        snippet: document.snippet,
      })),
    };
  },
  fetch_document: (args) => {
    const documentId = String(args.documentId);
    const document = documents[documentId as keyof typeof documents];

    if (!document) {
      return { documentId, error: 'document_not_found' };
    }

    return { documentId, title: document.title, content: document.content };
  },
  calculate_metric: (args, random) => ({
    metric: args.metric,
    value: Number((random.next() * 12 + 2).toFixed(2)),
    unit: 'percent',
  }),
};

export class ToolValidationError extends Error {
  constructor(
    readonly tool: string,
    message: string,
  ) {
    super(message);
    this.name = 'ToolValidationError';
  }
}

export function executeSimulatedTool(
  tool: string,
  args: ToolArguments,
  random: SeededRandom,
): ToolResult {
  if (!TOOL_NAMES.includes(tool as ToolName)) {
    throw new ToolValidationError(tool, `Unknown tool "${tool}".`);
  }

  const name = tool as ToolName;
  const parsed = argumentSchemas[name].safeParse(args);

  if (!parsed.success) {
    throw new ToolValidationError(name, 'Tool arguments failed schema validation.');
  }

  return {
    tool: name,
    output: { tool: name, ...implementations[name](parsed.data as ToolArguments, random) },
  };
}
