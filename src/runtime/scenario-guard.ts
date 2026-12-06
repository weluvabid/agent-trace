import { createHash, timingSafeEqual } from 'node:crypto';
import { GROQ_SYSTEM_PROMPT } from './instructions';

// SHA-256 signatures of the canonical system instructions and scenario prompts.
// Keep these allowlists on the server so the route validates exact UTF-8 content
// before calling Groq. Any instruction or scenario prompt change requires a new digest.
const allowedSystemPromptHash = '39552b18b0dbce16a129972c4e04ceddcf355b60bbaf891dd0fbf6201f9df09d';

const allowedScenarioPromptHashes = [
  '0cd45693b5f984ca698b08f5e0230174229d95f76324f5a1bb15001333458236',
  '25ee0b1a6dc3d34cef0f451ef9e82be2a745cafe37afc2a5a5a834319f5e50aa',
  '2ed14762ea39f7211117f0bb5a7dec18497c4eb94b9f88fab86021d73c50192f',
  '36dbd1e5271e0d018930b1fc20e250b235333f3a521215d48fe65a3ab2ff3018',
  'ca5af737bc0a0a552dea71c24ab312328707bed7b2158607a12f35ed0a84676a',
] as const;

function matchesSignature(prompt: string, signature: string): boolean {
  const candidate = createHash('sha256').update(prompt, 'utf8').digest();

  return timingSafeEqual(candidate, Buffer.from(signature, 'hex'));
}

function matchesAllowedScenarioPrompt(prompt: string): boolean {
  return allowedScenarioPromptHashes.some((hash) => matchesSignature(prompt, hash));
}

export function isAllowedGroqScenarioRequest(
  systemPrompt: string | undefined,
  userPrompts: readonly string[],
): boolean {
  return (
    systemPrompt !== undefined &&
    systemPrompt === GROQ_SYSTEM_PROMPT &&
    matchesSignature(systemPrompt, allowedSystemPromptHash) &&
    userPrompts.length === 1 &&
    matchesAllowedScenarioPrompt(userPrompts[0] ?? '')
  );
}
