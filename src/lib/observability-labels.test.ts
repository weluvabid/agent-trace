import { describe, expect, it } from 'vitest';
import { parseToolEvidence } from './observability-labels';

describe('parseToolEvidence', () => {
  it('deduplicates repeated tool names while preserving first-seen order', () => {
    expect(
      parseToolEvidence('fetch_document, search_knowledge_base, fetch_document, fetch_document'),
    ).toEqual(['fetch_document', 'search_knowledge_base']);
  });

  it('rejects evidence containing an unknown tool', () => {
    expect(parseToolEvidence('fetch_document, unknown_tool')).toEqual([]);
  });
});
