import { describe, expect, it } from 'vitest';
import { agentScenarios, getAgentScenario } from './scenarios';

describe('agent scenarios', () => {
  it('provides only known, non-empty scenario instructions', () => {
    expect(agentScenarios.length).toBeGreaterThanOrEqual(5);

    for (const scenario of agentScenarios) {
      expect(scenario.prompt.trim()).not.toBe('');
      expect(scenario.providers.length).toBeGreaterThan(0);
      expect(scenario.description.trim()).not.toBe('');
    }
  });

  it('marks the refund workflow as requiring human approval', () => {
    expect(getAgentScenario('refund-approval')).toMatchObject({
      requiresApproval: true,
      providers: ['groq', 'local_simulation'],
    });
  });

  it('rejects unknown scenario identifiers', () => {
    expect(() => getAgentScenario('unknown' as never)).toThrow(/Unknown AgentTrace scenario/);
  });
});
