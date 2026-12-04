import { z } from 'zod';
import { EXECUTION_STATUSES, TRACE_EVENT_TYPES } from './model';

export const executionStatusSchema = z.enum(EXECUTION_STATUSES);

export const traceEventSchema = z
  .object({
    id: z.string().min(1).max(256),
    executionId: z.string().min(1).max(256),
    parentEventId: z.string().min(1).max(256).optional(),
    sequence: z.number().int().nonnegative().safe(),
    timestamp: z.iso.datetime({ offset: true }),
    type: z.enum(TRACE_EVENT_TYPES),
    durationMs: z.number().finite().nonnegative().optional(),
    payload: z.unknown(),
  })
  .strict();

export const traceBatchSchema = z
  .object({
    executionId: z.string().min(1).max(256),
    events: z.array(traceEventSchema).max(10_000),
  })
  .strict()
  .superRefine((batch, context) => {
    for (const [index, event] of batch.events.entries()) {
      if (event.executionId !== batch.executionId) {
        context.addIssue({
          code: 'custom',
          path: ['events', index, 'executionId'],
          message: 'Trace event executionId must match its batch executionId.',
        });
      }
    }
  });
