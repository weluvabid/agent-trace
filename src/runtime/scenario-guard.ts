import { agentScenarios } from '@/features/executions/config/scenarios';
import { GROQ_SYSTEM_PROMPT } from './instructions';

const allowedScenarioPrompts = new Set(agentScenarios.map((scenario) => scenario.prompt));

export function isAllowedGroqScenarioRequest(
  systemPrompt: string | undefined,
  userPrompts: readonly string[],
): boolean {
  return (
    systemPrompt === GROQ_SYSTEM_PROMPT &&
    userPrompts.length === 1 &&
    allowedScenarioPrompts.has(userPrompts[0] ?? '')
  );
}
