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

const implementations: Readonly<
  Record<ToolName, (random: SeededRandom) => Readonly<Record<string, unknown>>>
> = {
  search_knowledge_base: (random) => ({
    matches: random.integer(1, 5),
    documents: ['policy-v3', 'support-guide-v2'],
  }),
  fetch_document: () => ({
    documentId: 'policy-v3',
    content:
      'Annual plans may qualify for a prorated refund. Orders are currently in transit when carrier handoff is complete.',
  }),
  calculate_metric: (random) => ({
    metric: 'conversion_rate',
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
    output: { tool: name, ...implementations[name](random) },
  };
}
