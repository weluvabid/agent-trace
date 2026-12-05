import MiniSearch from 'minisearch';
import { z } from 'zod';
import type { SeededRandom } from './random';
import { calculateScenarioMetric } from './fixtures/scenario-data';

export const TOOL_NAMES = ['search_knowledge_base', 'fetch_document', 'calculate_metric'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];
export type ToolArguments = Readonly<Record<string, unknown>>;
export interface ToolResult {
  readonly tool: ToolName;
  readonly output: Readonly<Record<string, unknown>>;
}

export interface KnowledgeDocument {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly content: string;
  readonly category: string;
  readonly version: number;
  readonly effectiveDate: string;
  readonly scope: string;
  readonly excludes: readonly string[];
  readonly tags: readonly string[];
}

const documents: readonly KnowledgeDocument[] = [
  {
    id: 'policy-v3',
    title: 'Annual subscription refund policy',
    summary: 'Eligibility and calculation rules for refunds on annual subscriptions.',
    category: 'subscriptions',
    version: 3,
    effectiveDate: '2026-01-01',
    scope:
      'Determines whether an annual subscription is eligible for a refund and how an eligible unused-term refund is calculated.',
    excludes: ['How to cancel a subscription', 'Payment failures and duplicate charges'],
    tags: ['annual plan', 'refund', 'proration', 'unused term'],
    content:
      'An annual subscription is eligible for a prorated refund only when the cancellation request is received before the current renewal date and the account has no outstanding balance. The refund is calculated as the original subscription price multiplied by the number of unused whole days divided by the total number of days in the paid subscription term. The cancellation date is excluded from unused days. Taxes are refunded in the same proportion when the original invoice itemised tax. Promotional discounts reduce the original subscription price before the calculation. Refunds are returned to the original payment method. This policy does not promise an immediate settlement; payment-provider processing time is outside the policy. Example: a 365-day plan costing ₹12,000 with 245 unused whole days has an eligible pre-tax refund of ₹8,054.79, calculated as 12,000 × 245 / 365.',
  },
  {
    id: 'cancellation-guide-v1',
    title: 'Subscription cancellation guide',
    summary: 'Steps to cancel, renewal cutoffs and account access after cancellation.',
    category: 'subscriptions',
    version: 1,
    effectiveDate: '2026-01-01',
    scope:
      'Explains the cancellation workflow, when a cancellation takes effect and what happens to account access.',
    excludes: ['Refund eligibility and refund amounts', 'Payment disputes'],
    tags: ['cancel', 'renewal', 'account access'],
    content:
      'An account owner can cancel from Settings → Billing → Manage subscription. The cancellation request must be confirmed on the final confirmation screen. A successful cancellation prevents the next renewal. Access remains available until the end of the already-paid subscription term unless the account is suspended for a separate reason. The billing page displays the effective end date. Cancellation does not itself establish refund eligibility; refund requests are assessed under the Annual Subscription Refund Policy.',
  },
  {
    id: 'billing-exceptions-v1',
    title: 'Billing exceptions and payment corrections',
    summary: 'Procedures for duplicate charges, failed payments and incorrect billing amounts.',
    category: 'billing',
    version: 1,
    effectiveDate: '2026-01-01',
    scope: 'Handles payment collection errors and billing ledger corrections.',
    excludes: ['Subscription cancellation', 'Prorated subscription refunds', 'Invoice downloads'],
    tags: ['duplicate charge', 'failed payment', 'billing correction'],
    content:
      'A duplicate charge is two settled payment transactions for the same invoice. Pending authorisations are not duplicate settled charges and may disappear when the bank releases them. For a duplicate settled charge, support must compare payment transaction IDs and invoice IDs before requesting a correction. A failed payment does not create a settled charge; the customer may retry using the billing page. Incorrect invoice totals must be checked against the plan price, applied discount and itemised tax before any ledger adjustment. Never promise a correction until the transactions have been verified.',
  },
  {
    id: 'payment-faq-v1',
    title: 'Payments, invoices and billing history FAQ',
    summary: 'Supported payment methods, payment confirmation and invoice access.',
    category: 'billing',
    version: 1,
    effectiveDate: '2026-01-01',
    scope:
      'Answers routine questions about payment methods, receipts, invoices and billing history.',
    excludes: ['Duplicate-charge investigation', 'Refund eligibility', 'Subscription cancellation'],
    tags: ['invoice', 'receipt', 'payment method', 'billing history'],
    content:
      'Customers can view completed payments and download the corresponding invoice from Settings → Billing → Billing history. An invoice is generated after a payment is confirmed as successful. The invoice includes the billed entity, plan, amount, discounts and applicable itemised taxes. Available payment methods are shown at checkout and may vary by region. A pending payment is not proof of successful collection. For duplicate settled transactions, use the Billing Exceptions and Payment Corrections procedure.',
  },
  {
    id: 'support-guide-v2',
    title: 'General customer support guide',
    summary: 'How to contact support and submit a useful support request.',
    category: 'support',
    version: 2,
    effectiveDate: '2026-01-01',
    scope:
      'Defines the standard support contact channel and information required to open a ticket.',
    excludes: ['Shipping and carrier tracking rules', 'Escalation ownership and severity'],
    tags: ['support ticket', 'contact support', 'order id'],
    content:
      'Customers can open a support request from Help → Contact support. A useful request includes the account email, a concise description, the affected product area and relevant reference IDs. Customers should not include passwords, full payment-card numbers or authentication codes. The support system returns a ticket reference that should be used for follow-up. This guide describes ticket submission only; escalation decisions are governed by the Support Escalation Procedure.',
  },
  {
    id: 'shipping-policy-v1',
    title: 'Shipping and delivery policy',
    summary: 'Carrier handoff, tracking updates and delivery estimate definitions.',
    category: 'orders',
    version: 1,
    effectiveDate: '2026-01-01',
    scope:
      'Defines shipment status transitions and how delivery estimates and tracking updates should be interpreted.',
    excludes: ['How to submit a general support ticket', 'Support escalation severity'],
    tags: ['shipping', 'carrier', 'tracking', 'delivery'],
    content:
      'An order changes to In Transit when the carrier records physical handoff from the fulfilment location. A tracking number may exist before the carrier publishes its first scan; the first scan can be delayed while the parcel moves through carrier intake. Delivery estimates are estimates supplied by the carrier and are not guaranteed delivery appointments. A shipment with no carrier scan for two business days after handoff is considered tracking-stalled and should be referred to support with the order ID and tracking number. This policy does not define support escalation priority.',
  },
  {
    id: 'support-escalation-v1',
    title: 'Support escalation procedure',
    summary: 'Severity classification, escalation triggers, evidence and ownership.',
    category: 'support',
    version: 1,
    effectiveDate: '2026-01-01',
    scope:
      'Determines when an existing support ticket must be escalated, what evidence is required and who owns the next step.',
    excludes: ['Initial ticket submission', 'Refund and shipping policy decisions'],
    tags: ['escalation', 'severity', 'ownership', 'incident'],
    content:
      'Escalate a ticket when the issue affects multiple customers, blocks a core account workflow, involves suspected account compromise, or remains unresolved beyond the published response target. Include the ticket reference, affected account or order reference, timestamps with timezone, observed behaviour, expected behaviour and troubleshooting already completed. Suspected account compromise is immediately assigned to the security queue. A single-customer how-to question remains in standard support unless another escalation trigger applies. Escalation changes ownership and priority; it does not change the underlying billing, refund or shipping policy.',
  },
];

const searchIndex = new MiniSearch<KnowledgeDocument>({
  fields: ['title', 'summary', 'content', 'category', 'tags'],
  storeFields: ['id', 'title', 'summary', 'category', 'version', 'scope'],
  searchOptions: {
    boost: { title: 5, summary: 3, tags: 2.5, category: 1.5, content: 1 },
    fuzzy: 0.2,
    prefix: true,
  },
});

searchIndex.addAll(documents);

const documentById = new Map(documents.map((document) => [document.id, document]));

const argumentSchemas: Readonly<Record<ToolName, z.ZodType>> = {
  search_knowledge_base: z.object({ query: z.string().min(1).max(500) }).strict(),
  fetch_document: z.object({ documentId: z.string().min(1).max(128) }).strict(),
  calculate_metric: z
    .object({ metric: z.enum(['conversion_rate', 'account_eligibility']) })
    .strict(),
};

const implementations: Readonly<
  Record<ToolName, (args: ToolArguments, random: SeededRandom) => Readonly<Record<string, unknown>>>
> = {
  search_knowledge_base: (args) => {
    const query = String(args.query).trim();
    const hits = searchIndex
      .search(query, {
        boost: { title: 5, summary: 3, tags: 2.5, category: 1.5, content: 1 },
        fuzzy: 0.2,
        prefix: true,
      })
      .slice(0, 4);

    return {
      query,
      matches: hits.length,
      documents: hits.map((hit) => {
        const document = documentById.get(hit.id);

        return {
          documentId: hit.id,
          title: hit.title,
          summary: hit.summary,
          category: hit.category,
          scope: document?.scope,
          score: Number(hit.score.toFixed(4)),
          snippet: document?.content.slice(0, 280),
        };
      }),
      ...(hits.length === 0
        ? {
            message:
              'No relevant knowledge-base documents matched this query. Do not broaden the search repeatedly; answer that the available corpus does not contain the requested evidence.',
          }
        : {}),
    };
  },
  fetch_document: (args) => {
    const documentId = String(args.documentId);
    const document = documentById.get(documentId);

    if (!document) return { documentId, error: 'document_not_found' };

    return {
      documentId,
      title: document.title,
      version: document.version,
      effectiveDate: document.effectiveDate,
      scope: document.scope,
      content: document.content,
    };
  },
  calculate_metric: (args) => ({
    ...calculateScenarioMetric(args.metric as 'conversion_rate' | 'account_eligibility'),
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
  if (!TOOL_NAMES.includes(tool as ToolName))
    throw new ToolValidationError(tool, `Unknown tool "${tool}".`);

  const name = tool as ToolName;
  const parsed = argumentSchemas[name].safeParse(args);

  if (!parsed.success)
    throw new ToolValidationError(name, 'Tool arguments failed schema validation.');

  return {
    tool: name,
    output: { tool: name, ...implementations[name](parsed.data as ToolArguments, random) },
  };
}
