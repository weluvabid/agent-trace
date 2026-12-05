import { describe, expect, it } from 'vitest';
import { SeededRandom } from './random';
import { executeSimulatedTool } from './tools';
import { calculateScenarioMetric } from './fixtures/scenario-data';

describe('simulated tool registry', () => {
  it('calculates business metrics from the canonical scenario observations', () => {
    const conversion = calculateScenarioMetric('conversion_rate');
    const eligibility = calculateScenarioMetric('account_eligibility');

    expect(conversion).toMatchObject({
      metric: 'conversion_rate',
      sampleSize: 12,
      dataset: 'agenttrace-business-scenario-v1',
      periodStart: '2026-09-07',
      periodEnd: '2026-11-23',
      value: 3.86,
    });
    expect(eligibility).toMatchObject({
      metric: 'account_eligibility',
      sampleSize: 12,
      value: 82.22,
    });
    expect(conversion.denominator).toBeGreaterThan(conversion.numerator);
    expect(eligibility.denominator).toBeGreaterThan(eligibility.numerator);
  });

  it('returns identical metric results through the shared tool registry', () => {
    const first = executeSimulatedTool(
      'calculate_metric',
      { metric: 'conversion_rate' },
      new SeededRandom(7),
    );
    const second = executeSimulatedTool(
      'calculate_metric',
      { metric: 'conversion_rate' },
      new SeededRandom(99),
    );

    expect(first).toEqual(second);
    expect(first.output).toMatchObject({
      metric: 'conversion_rate',
      unit: 'percent',
      numerator: expect.any(Number),
      denominator: expect.any(Number),
      dataset: 'agenttrace-business-scenario-v1',
    });
  });

  it('keeps metric results deterministic regardless of the supplied random source', () => {
    const first = executeSimulatedTool(
      'calculate_metric',
      { metric: 'conversion_rate' },
      new SeededRandom(7),
    );
    const second = executeSimulatedTool(
      'calculate_metric',
      { metric: 'conversion_rate' },
      new SeededRandom(7),
    );

    expect(first).toEqual(second);
    expect(first.output.value).toBeGreaterThan(0);
  });

  it('returns the requested document instead of a fixed document', () => {
    const random = new SeededRandom(7);
    const policy = executeSimulatedTool('fetch_document', { documentId: 'policy-v3' }, random);
    const support = executeSimulatedTool(
      'fetch_document',
      { documentId: 'support-guide-v2' },
      random,
    );

    expect(policy.output).toMatchObject({
      documentId: 'policy-v3',
      content: expect.stringContaining('prorated refund'),
    });
    expect(support.output).toMatchObject({
      documentId: 'support-guide-v2',
      content: expect.stringContaining('open a support request'),
    });

    const shipping = executeSimulatedTool(
      'fetch_document',
      { documentId: 'shipping-policy-v1' },
      random,
    );

    expect(shipping.output).toMatchObject({
      documentId: 'shipping-policy-v1',
      content: expect.stringContaining('physical handoff'),
    });
    expect(support.output.documentId).not.toBe(policy.output.documentId);
  });

  it('returns a structured not-found result for an unknown document', () => {
    const result = executeSimulatedTool(
      'fetch_document',
      { documentId: 'missing-document' },
      new SeededRandom(7),
    );

    expect(result.output).toMatchObject({
      documentId: 'missing-document',
      error: 'document_not_found',
    });
  });

  it('returns document snippets from knowledge-base search', () => {
    const result = executeSimulatedTool(
      'search_knowledge_base',
      { query: 'annual refund policy' },
      new SeededRandom(7),
    );

    expect(result.output.documents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ documentId: 'policy-v3', snippet: expect.any(String) }),
      ]),
    );
  });

  it('ranks the refund policy ahead of unrelated support documents', () => {
    const result = executeSimulatedTool(
      'search_knowledge_base',
      { query: 'annual subscription prorated refund eligibility' },
      new SeededRandom(7),
    );
    const documents = result.output.documents as { documentId: string; score: number }[];

    expect(documents[0]?.documentId).toBe('policy-v3');
    expect(documents.some((document) => document.documentId === 'support-guide-v2')).toBe(false);
  });

  it('returns no results for an unrelated query instead of returning the entire corpus', () => {
    const result = executeSimulatedTool(
      'search_knowledge_base',
      { query: 'quantum entanglement telescope' },
      new SeededRandom(7),
    );

    expect(result.output).toMatchObject({ matches: 0, documents: [] });
  });

  it('keeps the corpus documents within distinct subject boundaries', () => {
    const policy = executeSimulatedTool(
      'fetch_document',
      { documentId: 'policy-v3' },
      new SeededRandom(7),
    );
    const cancellation = executeSimulatedTool(
      'fetch_document',
      { documentId: 'cancellation-guide-v1' },
      new SeededRandom(7),
    );

    expect(policy.output.content).toContain('refund');
    expect(cancellation.output.content).toContain('Settings');
    expect(cancellation.output.content).toContain('does not itself establish refund eligibility');
  });

  it('rejects unknown tools and invalid arguments', () => {
    const random = new SeededRandom(7);

    expect(() => executeSimulatedTool('delete_account', {}, random)).toThrow();
    expect(() => executeSimulatedTool('fetch_document', {}, random)).toThrow();
  });
});
