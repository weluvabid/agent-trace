import { describe, expect, it } from 'vitest';
import { SeededRandom } from './random';
import { executeSimulatedTool } from './tools';

describe('simulated tool registry', () => {
  it('executes deterministic tools using the supplied random source', () => {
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
      content: expect.stringContaining('carrier handoff'),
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

  it('rejects unknown tools and invalid arguments', () => {
    const random = new SeededRandom(7);

    expect(() => executeSimulatedTool('delete_account', {}, random)).toThrow();
    expect(() => executeSimulatedTool('fetch_document', {}, random)).toThrow();
  });
});
