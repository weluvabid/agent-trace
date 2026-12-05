import { RUNTIME_INTENTS } from '@/config/intents';
import { z } from 'zod';

const retryPolicySchema = z
  .object({
    maxRetries: z.number().int().min(0).max(10),
    baseDelayMs: z.number().finite().min(0).max(60_000),
  })
  .strict();

const behaviourSchema = z
  .object({
    toolFailureProbability: z.number().finite().min(0).max(1),
    approvalProbability: z.number().finite().min(0).max(1),
    meanToolLatencyMs: z.number().finite().positive().max(60_000),
    latencySigma: z.number().finite().min(0).max(2),
    environmentDegradationProbability: z.number().finite().min(0).max(1),
    retryPolicy: retryPolicySchema,
  })
  .strict();

const simulationConfigSchema = z
  .object({
    seed: z.number().int().min(0).max(0xffff_ffff),
    executionCount: z.number().int().min(1).max(1_000),
    maxSteps: z.number().int().min(1).max(100),
    behaviour: behaviourSchema,
  })
  .strict();

const requestIdSchema = z.string().uuid();

export const runtimeCommandSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal(RUNTIME_INTENTS.simulationStart),
      requestId: requestIdSchema,
      config: simulationConfigSchema,
      input: z.string().min(1).max(12_000),
      provider: z.enum(['local_simulation', 'groq']).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal(RUNTIME_INTENTS.simulationCancel),
      requestId: requestIdSchema,
      executionId: z.string().min(1).max(256),
    })
    .strict(),
  z
    .object({
      type: z.literal(RUNTIME_INTENTS.approvalResolve),
      requestId: requestIdSchema,
      executionId: z.string().min(1).max(256),
      approved: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal(RUNTIME_INTENTS.simulationResume),
      requestId: requestIdSchema,
      executionId: z.string().min(1).max(256),
    })
    .strict(),
]);
