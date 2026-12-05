import { describe, expect, it } from 'vitest';
import { initialEvaluationSuites } from './suites';

describe('initial evaluation suites', () => {
  it('matches the Groq research tool contract and keeps research separate from approval', () => {
    const suite = initialEvaluationSuites.find((item) => item.id === 'suite_groq_agent_quality');

    expect(suite?.version).toBe(2);
    expect(suite?.assertions).toEqual(
      expect.arrayContaining([
        { type: 'required_tool', tool: 'search_knowledge_base' },
        { type: 'required_tool', tool: 'fetch_document' },
        { type: 'required_event', event: 'output' },
      ]),
    );
    expect(
      suite?.assertions.some(
        (assertion) =>
          (assertion.type === 'required_tool' && assertion.tool === 'request_human_approval') ||
          (assertion.type === 'required_event' && assertion.event.startsWith('approval_')),
      ),
    ).toBe(false);
  });

  it('covers the Groq approval handoff in its own evaluation suite', () => {
    const suite = initialEvaluationSuites.find(
      (item) => item.id === 'suite_groq_approval_lifecycle',
    );

    expect(suite?.assertions).toEqual(
      expect.arrayContaining([
        { type: 'required_tool', tool: 'request_human_approval' },
        { type: 'required_event', event: 'approval_requested' },
        { type: 'required_event', event: 'approval_resolved' },
        { type: 'required_event', event: 'output' },
      ]),
    );
  });

  it('keeps local simulation approval lifecycle assertions in a separate suite', () => {
    const suite = initialEvaluationSuites.find(
      (item) => item.id === 'suite_local_approval_lifecycle',
    );

    expect(suite?.assertions).toEqual(
      expect.arrayContaining([
        { type: 'required_event', event: 'approval_requested' },
        { type: 'required_event', event: 'approval_resolved' },
      ]),
    );
  });
});
