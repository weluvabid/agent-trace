import { describe, expect, it, vi } from 'vitest';
import { RUNTIME_INTENTS } from '@/config/intents';
import { DEFAULT_SIMULATION_CONFIG } from '../../runtime/contracts';
import type {
  RuntimeCommand,
  RuntimeMessage,
  SimulationConfig,
  SimulationRecord,
} from '../../runtime/contracts';
import { GroqProviderUnavailableError } from '../../runtime/groq-agent';
import { SimulationCoordinator } from './simulation-coordinator';
import type { SimulationCoordinatorDependencies } from './simulation-coordinator';

function createRecord(id: string): SimulationRecord {
  return {
    execution: {
      id,
      agentVersionId: 'agent_local_simulation_v1_1',
      status: 'completed',
      startedAt: '2026-12-05T00:00:00.000Z',
      completedAt: '2026-12-05T00:00:01.000Z',
      isSimulated: true,
    },
    events: [
      {
        id: `${id}:evt:0`,
        executionId: id,
        sequence: 0,
        timestamp: '2026-12-05T00:00:00.000Z',
        type: 'input',
        payload: { text: 'test' },
      },
      {
        id: `${id}:evt:1`,
        executionId: id,
        sequence: 1,
        timestamp: '2026-12-05T00:00:01.000Z',
        type: 'output',
        payload: { text: 'done' },
      },
    ],
    seed: 42,
    algorithmVersion: '1.1.0',
    configHash: 'config-hash',
  };
}

function createHarness(options?: {
  readonly claim?: () => Promise<{
    readonly claimed: boolean;
    readonly existing?: { readonly executionIds: readonly string[] };
  }>;
  readonly delay?: (milliseconds: number) => Promise<void>;
  readonly simulateGroq?: SimulationCoordinatorDependencies['simulateGroq'];
  readonly heartbeatExecution?: SimulationCoordinatorDependencies['heartbeatExecution'];
}) {
  let executionCounter = 0;
  const records = new Map<string, SimulationRecord>();
  const messages: RuntimeMessage[] = [];
  const finishRequest = vi.fn(async () => undefined);
  const insert = vi.fn(async (record: SimulationRecord) => {
    records.set(record.execution.id, record);
  });
  const update = vi.fn(async (record: SimulationRecord) => {
    records.set(record.execution.id, record);
  });
  const simulate = vi.fn((_input: string, _config: SimulationConfig, _index: number, id?: string) =>
    createRecord(id ?? 'execution-generated'),
  );
  const coordinator = new SimulationCoordinator({
    claimRequest:
      options?.claim ??
      (async () => ({
        claimed: true,
      })),
    finishRequest,
    repository: {
      get: async (id) => records.get(id),
      insert,
      update,
    },
    heartbeatExecution: options?.heartbeatExecution,
    withExecutionLock: async <T>(_id: string, task: () => Promise<T>): Promise<T> => task(),
    putWorkspaceRecord: async () => undefined,
    simulate,
    simulateGroq: options?.simulateGroq,
    send: (message) => messages.push(message),
    delay: options?.delay ?? (async () => undefined),
    now: () => '2026-12-05T00:00:02.000Z',
    createExecutionId: () => `execution-${++executionCounter}`,
  });

  return { coordinator, records, messages, finishRequest, insert, update, simulate };
}

function startCommand(
  overrides: Partial<Extract<RuntimeCommand, { type: 'simulation.start' }>> = {},
) {
  return {
    type: RUNTIME_INTENTS.simulationStart,
    requestId: 'a1b2c3d4-e5f6-4789-a012-123456789abc',
    input: 'test input',
    config: { ...DEFAULT_SIMULATION_CONFIG, executionCount: 1 },
    ...overrides,
  } satisfies Extract<RuntimeCommand, { type: 'simulation.start' }>;
}

describe('SimulationCoordinator', () => {
  it('cancels approval waiters locally and leaves foreign running executions to their owner', async () => {
    const harness = createHarness();
    const running = createRecord('execution-running');
    const waiting = createRecord('execution-waiting');

    harness.records.set(running.execution.id, {
      ...running,
      execution: { ...running.execution, status: 'running', completedAt: undefined },
    });
    harness.records.set(waiting.execution.id, {
      ...waiting,
      execution: { ...waiting.execution, status: 'waiting_approval', completedAt: undefined },
    });

    await harness.coordinator.stopExecutions([running.execution.id, waiting.execution.id]);

    expect(harness.records.get(running.execution.id)?.execution.status).toBe('running');

    const cancelled = harness.records.get(waiting.execution.id);

    expect(cancelled?.execution.status).toBe('cancelled');
    expect(cancelled?.events).toHaveLength(3);
    expect(cancelled?.events.at(-1)).toMatchObject({
      type: 'error',
      payload: { code: 'SIMULATION_CANCELLED', source: 'workspace_stop' },
    });
  });
  it('creates exactly one local execution even when a legacy request asks for multiple runs', async () => {
    const harness = createHarness();

    await harness.coordinator.handle(
      startCommand({ config: { ...DEFAULT_SIMULATION_CONFIG, executionCount: 5 } }),
    );

    expect(harness.simulate).toHaveBeenCalledTimes(1);
    expect(harness.simulate).toHaveBeenCalledWith(
      'test input',
      { ...DEFAULT_SIMULATION_CONFIG, executionCount: 1 },
      0,
      'execution-1',
    );
    expect(harness.records.size).toBe(1);
    expect(harness.messages).toContainEqual({
      type: RUNTIME_INTENTS.simulationProgress,
      completed: 1,
      total: 1,
    });
  });

  it('persists running checkpoints and the terminal record before accepting a request', async () => {
    const harness = createHarness();

    await harness.coordinator.handle(startCommand());

    expect(harness.insert).toHaveBeenCalledTimes(1);
    expect(harness.update).toHaveBeenCalled();
    expect(harness.records.get('execution-1')?.execution.status).toBe('completed');
    expect(harness.records.get('execution-1')?.workerLease).toBeUndefined();
    expect(harness.finishRequest).toHaveBeenCalledWith(
      'a1b2c3d4-e5f6-4789-a012-123456789abc',
      'completed',
    );
    expect(harness.messages.at(-1)).toMatchObject({
      type: RUNTIME_INTENTS.commandAccepted,
      executionId: 'execution-1',
    });
  });

  it('preserves a failed Groq trace and starts a separate local fallback execution', async () => {
    const simulateGroq: NonNullable<SimulationCoordinatorDependencies['simulateGroq']> = async (
      _input,
      _config,
      executionId,
      _signal,
      onEvent,
    ) => {
      await onEvent({
        id: `${executionId}:evt:0`,
        executionId,
        sequence: 0,
        timestamp: '2026-12-05T00:00:01.000Z',
        type: 'input',
        payload: { text: 'test input', source: 'groq' },
      });
      throw new GroqProviderUnavailableError('Groq rate limit reached.');
    };
    const harness = createHarness({ simulateGroq });

    await harness.coordinator.handle(startCommand({ provider: 'groq' }));

    expect(harness.records.get('execution-1')?.execution).toMatchObject({
      status: 'failed',
      provider: 'groq',
    });
    expect(harness.records.get('execution-1')?.events.at(-1)).toMatchObject({
      type: 'error',
      payload: { code: 'WORKER_EXECUTION_FAILED' },
    });
    expect(harness.records.get('execution-2')?.execution).toMatchObject({
      status: 'completed',
      provider: 'local_simulation',
      isSimulated: true,
      fallbackFromExecutionId: 'execution-1',
      fallbackReason: 'Groq rate limit reached.',
    });
    expect(harness.messages).toContainEqual({
      type: RUNTIME_INTENTS.providerFallback,
      failedExecutionId: 'execution-1',
      fallbackExecutionId: 'execution-2',
      reason: 'Groq rate limit reached.',
    });
    expect(harness.messages.at(-1)).toMatchObject({
      type: RUNTIME_INTENTS.commandAccepted,
      executionId: 'execution-2',
    });
    expect(harness.finishRequest).toHaveBeenCalledWith(
      'a1b2c3d4-e5f6-4789-a012-123456789abc',
      'completed',
    );
  });

  it('persists Groq inference events incrementally and records the resolved model', async () => {
    const simulateGroq: NonNullable<SimulationCoordinatorDependencies['simulateGroq']> = async (
      _input,
      _config,
      executionId,
      _signal,
      onEvent,
    ) => {
      await onEvent({
        id: `${executionId}:evt:0`,
        executionId,
        sequence: 0,
        timestamp: '2026-12-05T00:00:01.000Z',
        type: 'input',
        payload: { text: 'test input', source: 'groq' },
      });

      return {
        model: 'test-model',
        usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
        toolCalls: 0,
        steps: 1,
      };
    };
    const harness = createHarness({ simulateGroq });

    await harness.coordinator.handle(startCommand({ provider: 'groq' }));

    const record = harness.records.get('execution-1');

    expect(record?.execution).toMatchObject({
      status: 'completed',
      isSimulated: false,
      provider: 'groq',
      model: 'test-model',
    });
    expect(record?.events).toHaveLength(1);
    expect(harness.insert).toHaveBeenCalledTimes(1);
    expect(harness.update).toHaveBeenCalled();
    expect(harness.finishRequest).toHaveBeenCalledWith(
      'a1b2c3d4-e5f6-4789-a012-123456789abc',
      'completed',
    );
  });

  it('continues the original Groq run after approval is resolved by the inspector', async () => {
    const simulateGroq: NonNullable<SimulationCoordinatorDependencies['simulateGroq']> = async (
      _input,
      _config,
      _executionId,
      _signal,
      _onEvent,
      requestApproval,
    ) => {
      const approved = await requestApproval({
        reason: 'Refund request requires review.',
        requestedAction: 'Issue a refund of ₹4,500.',
      });

      expect(approved).toBe(true);

      return {
        model: 'test-model',
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
        toolCalls: 1,
        steps: 2,
      };
    };
    const harness = createHarness({ simulateGroq });
    const run = harness.coordinator.handle(startCommand({ provider: 'groq' }));

    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (harness.records.get('execution-1')?.execution.status === 'waiting_approval') break;

      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(harness.records.get('execution-1')?.execution.status).toBe('waiting_approval');
    expect(harness.records.get('execution-1')?.events.at(-1)).toMatchObject({
      type: 'approval_requested',
      payload: {
        reason: 'Refund request requires review.',
        requestedAction: 'Issue a refund of ₹4,500.',
        provider: 'groq',
      },
    });

    await harness.coordinator.handle({
      type: RUNTIME_INTENTS.approvalResolve,
      requestId: 'c1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-1',
      approved: true,
    });
    await run;

    const record = harness.records.get('execution-1');

    expect(record?.execution.status).toBe('completed');
    expect(record?.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'approval_requested' }),
        expect.objectContaining({
          type: 'approval_resolved',
          payload: { approved: true, decision: 'approved' },
        }),
      ]),
    );
  });

  it('cancels a Groq execution while it is waiting for human approval', async () => {
    const simulateGroq: NonNullable<SimulationCoordinatorDependencies['simulateGroq']> = async (
      _input,
      _config,
      _executionId,
      _signal,
      _onEvent,
      requestApproval,
    ) => {
      await requestApproval({
        reason: 'Refund request requires review.',
        requestedAction: 'Issue a refund of ₹4,500.',
      });

      return {
        model: 'test-model',
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
        toolCalls: 1,
        steps: 2,
      };
    };
    const harness = createHarness({ simulateGroq });
    const run = harness.coordinator.handle(startCommand({ provider: 'groq' }));

    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (harness.records.get('execution-1')?.execution.status === 'waiting_approval') break;

      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    await harness.coordinator.handle({
      type: RUNTIME_INTENTS.simulationCancel,
      requestId: 'b1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-1',
    });
    await run;

    const record = harness.records.get('execution-1');

    expect(record?.execution.status).toBe('cancelled');
    expect(record?.events.some((event) => event.type === 'approval_requested')).toBe(true);
    expect(record?.events.at(-1)).toMatchObject({
      type: 'error',
      payload: { code: 'SIMULATION_CANCELLED', retryable: false },
    });
  });

  it('records a rejected Groq approval and completes the workflow', async () => {
    const simulateGroq: NonNullable<SimulationCoordinatorDependencies['simulateGroq']> = async (
      _input,
      _config,
      _executionId,
      _signal,
      _onEvent,
      requestApproval,
    ) => {
      await requestApproval({
        reason: 'Refund request requires review.',
        requestedAction: 'Issue a refund of ₹4,500.',
      });

      return {
        model: 'test-model',
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
        toolCalls: 1,
        steps: 2,
      };
    };
    const harness = createHarness({ simulateGroq });
    const run = harness.coordinator.handle(startCommand({ provider: 'groq' }));

    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (harness.records.get('execution-1')?.execution.status === 'waiting_approval') break;

      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    await harness.coordinator.handle({
      type: RUNTIME_INTENTS.approvalResolve,
      requestId: 'c1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-1',
      approved: false,
    });
    await run;

    const record = harness.records.get('execution-1');

    expect(record?.execution.status).toBe('completed');
    expect(record?.events.at(-1)).toMatchObject({
      type: 'approval_resolved',
      payload: { approved: false, decision: 'rejected' },
    });
    expect(record?.events.some((event) => event.type === 'output')).toBe(false);
  });

  it('refreshes the worker lease while a Groq provider request remains in flight', async () => {
    vi.useFakeTimers();

    try {
      const heartbeatExecution = vi.fn(async () => true);
      const simulateGroq: NonNullable<
        SimulationCoordinatorDependencies['simulateGroq']
      > = async () => {
        await vi.advanceTimersByTimeAsync(15_000);

        return {
          model: 'test-model',
          usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
          toolCalls: 0,
          steps: 1,
        };
      };
      const harness = createHarness({ simulateGroq, heartbeatExecution });

      await harness.coordinator.handle(startCommand({ provider: 'groq' }));

      expect(heartbeatExecution).toHaveBeenCalledWith(
        'execution-1',
        'a1b2c3d4-e5f6-4789-a012-123456789abc',
        '2026-12-05T00:00:02.000Z',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('aborts an in-flight Groq request and persists a cancelled execution', async () => {
    const simulateGroq: NonNullable<SimulationCoordinatorDependencies['simulateGroq']> = async (
      _input,
      _config,
      executionId,
      signal,
      onEvent,
    ) => {
      const aborted = new Promise<never>((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => reject(new DOMException('Execution cancelled.', 'AbortError')),
          { once: true },
        );
      });

      await onEvent({
        id: `${executionId}:evt:0`,
        executionId,
        sequence: 0,
        timestamp: '2026-12-05T00:00:01.000Z',
        type: 'input',
        payload: { text: 'test input', source: 'groq' },
      });
      await coordinator.handle({
        type: RUNTIME_INTENTS.simulationCancel,
        requestId: 'b1b2c3d4-e5f6-4789-a012-123456789abc',
        executionId,
      });

      return aborted;
    };
    const harness = createHarness({ simulateGroq });
    const coordinator: SimulationCoordinator = harness.coordinator;

    await coordinator.handle(startCommand({ provider: 'groq' }));

    const record = harness.records.get('execution-1');

    expect(record?.execution.status).toBe('cancelled');
    expect(record?.events.at(-1)).toMatchObject({
      type: 'error',
      payload: { code: 'SIMULATION_CANCELLED', retryable: false },
    });
    expect(harness.finishRequest).toHaveBeenCalledWith(
      'a1b2c3d4-e5f6-4789-a012-123456789abc',
      'failed',
      'Execution cancelled.',
    );
    expect(harness.messages).toContainEqual(
      expect.objectContaining({
        type: RUNTIME_INTENTS.commandAccepted,
        requestId: 'a1b2c3d4-e5f6-4789-a012-123456789abc',
      }),
    );
    expect(
      harness.messages.findIndex(
        (message) =>
          message.type === RUNTIME_INTENTS.executionUpdated &&
          message.record.execution.status === 'cancelled',
      ),
    ).toBeLessThan(
      harness.messages.findIndex(
        (message) =>
          message.type === RUNTIME_INTENTS.commandAccepted &&
          message.requestId === 'a1b2c3d4-e5f6-4789-a012-123456789abc',
      ),
    );
  });

  it('does not execute a request that has already been claimed', async () => {
    const harness = createHarness({
      claim: async () => ({
        claimed: false,
        existing: {
          id: 'request-existing',
          status: 'completed',
          executionIds: ['execution-existing'],
          createdAt: '2026-12-05T00:00:00.000Z',
          updatedAt: '2026-12-05T00:00:01.000Z',
        },
      }),
    });

    await harness.coordinator.handle(startCommand());

    expect(harness.simulate).not.toHaveBeenCalled();
    expect(harness.insert).not.toHaveBeenCalled();
    expect(harness.messages).toContainEqual({
      type: RUNTIME_INTENTS.commandAccepted,
      requestId: 'a1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-existing',
    });
  });

  it('resolves approval and resumes the execution through the same repository boundary', async () => {
    const harness = createHarness();
    const pendingRecord = createRecord('execution-approval');

    harness.records.set('execution-approval', {
      ...pendingRecord,
      execution: {
        ...pendingRecord.execution,
        status: 'waiting_approval',
        completedAt: undefined,
      },
      events: [
        {
          id: 'execution-approval:approval-requested',
          executionId: 'execution-approval',
          sequence: 0,
          timestamp: '2026-12-05T00:00:00.000Z',
          type: 'approval_requested',
          payload: { approvalId: 'approval-1' },
        },
      ],
    });

    await harness.coordinator.handle({
      type: RUNTIME_INTENTS.approvalResolve,
      requestId: 'c1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-approval',
      approved: true,
    });

    expect(harness.records.get('execution-approval')?.execution.status).toBe('running');

    await harness.coordinator.handle({
      type: RUNTIME_INTENTS.simulationResume,
      requestId: 'd1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-approval',
    });

    expect(harness.records.get('execution-approval')?.execution.status).toBe('completed');
    expect(harness.records.get('execution-approval')?.events.at(-1)).toMatchObject({
      type: 'output',
      payload: { simulated: true },
    });
  });

  it('ignores stale manual resume commands for Groq executions', async () => {
    const harness = createHarness();
    const completedGroqRecord = createRecord('execution-groq-completed');

    harness.records.set('execution-groq-completed', {
      ...completedGroqRecord,
      execution: { ...completedGroqRecord.execution, provider: 'groq', isSimulated: false },
    });

    await harness.coordinator.handle({
      type: RUNTIME_INTENTS.simulationResume,
      requestId: 'e1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-groq-completed',
    });

    expect(harness.update).not.toHaveBeenCalled();
    expect(harness.messages).toContainEqual({
      type: RUNTIME_INTENTS.commandAccepted,
      requestId: 'e1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-groq-completed',
    });
  });

  it('cancels a local execution that is waiting for approval after simulation playback ends', async () => {
    const harness = createHarness();

    harness.simulate.mockImplementation((_input, _config, _index, id) => {
      const record = createRecord(id ?? 'execution-generated');

      return {
        ...record,
        execution: {
          ...record.execution,
          status: 'waiting_approval',
          provider: 'local_simulation',
          completedAt: undefined,
        },
        events: [
          ...record.events,
          {
            id: `${record.execution.id}:approval-requested`,
            executionId: record.execution.id,
            sequence: record.events.length,
            timestamp: '2026-12-05T00:00:01.000Z',
            type: 'approval_requested',
            payload: { reason: 'Review required.', requestedAction: 'Continue task.' },
          },
        ],
      };
    });

    await harness.coordinator.handle(startCommand());

    expect(harness.records.get('execution-1')?.execution.status).toBe('waiting_approval');

    await harness.coordinator.handle({
      type: RUNTIME_INTENTS.simulationCancel,
      requestId: 'b1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-1',
    });

    const cancelled = harness.records.get('execution-1');

    expect(cancelled?.execution.status).toBe('cancelled');
    expect(cancelled?.events.at(-1)).toMatchObject({
      type: 'error',
      payload: { code: 'SIMULATION_CANCELLED', source: 'workspace_stop' },
    });
    expect(harness.messages).toContainEqual(
      expect.objectContaining({
        type: RUNTIME_INTENTS.executionUpdated,
        record: expect.objectContaining({
          execution: expect.objectContaining({ status: 'cancelled' }),
        }),
      }),
    );
    expect(harness.messages.some((message) => message.type === RUNTIME_INTENTS.commandError)).toBe(
      false,
    );
  });

  it('cancels the active execution and persists a cancellation event', async () => {
    // let coordinator: SimulationCoordinator | undefined;
    let cancellationSent = false;
    const harness = createHarness({
      delay: async () => {
        if (cancellationSent) return;

        cancellationSent = true;
        await coordinator?.handle({
          type: RUNTIME_INTENTS.simulationCancel,
          requestId: 'b1b2c3d4-e5f6-4789-a012-123456789abc',
          executionId: 'execution-1',
        });
      },
    });
    const coordinator: SimulationCoordinator | undefined = harness.coordinator;

    await coordinator.handle(startCommand());

    const record = harness.records.get('execution-1');

    expect(record?.execution.status).toBe('cancelled');
    expect(record?.events.at(-1)).toMatchObject({
      type: 'error',
      payload: { code: 'SIMULATION_CANCELLED', retryable: false },
    });
    expect(harness.simulate).toHaveBeenCalledTimes(1);
    expect(harness.messages).toContainEqual({
      type: RUNTIME_INTENTS.cancelRequested,
      requestId: 'b1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-1',
    });
    expect(harness.messages).toContainEqual({
      type: RUNTIME_INTENTS.commandAccepted,
      requestId: 'a1b2c3d4-e5f6-4789-a012-123456789abc',
      executionId: 'execution-1',
    });
    expect(
      harness.messages.findIndex(
        (message) =>
          message.type === RUNTIME_INTENTS.executionUpdated &&
          message.record.execution.status === 'cancelled',
      ),
    ).toBeLessThan(
      harness.messages.findIndex(
        (message) =>
          message.type === RUNTIME_INTENTS.commandAccepted &&
          message.requestId === 'a1b2c3d4-e5f6-4789-a012-123456789abc',
      ),
    );
  });

  it('marks the request failed and preserves a failure event after a checkpoint write fails', async () => {
    const harness = createHarness();

    harness.update.mockRejectedValueOnce(new Error('IndexedDB checkpoint failed.'));

    await harness.coordinator.handle(startCommand());

    const record = harness.records.get('execution-1');

    expect(record?.execution.status).toBe('failed');
    expect(record?.events.at(-1)).toMatchObject({
      type: 'error',
      payload: {
        code: 'WORKER_EXECUTION_FAILED',
        message: 'IndexedDB checkpoint failed.',
      },
    });
    expect(harness.finishRequest).toHaveBeenCalledWith(
      'a1b2c3d4-e5f6-4789-a012-123456789abc',
      'failed',
      'IndexedDB checkpoint failed.',
    );
    expect(harness.messages).toContainEqual(
      expect.objectContaining({
        type: RUNTIME_INTENTS.commandError,
        requestId: 'a1b2c3d4-e5f6-4789-a012-123456789abc',
      }),
    );
  });

  it('finalizes a claimed request as failed when its configuration is invalid', async () => {
    const harness = createHarness();
    const invalidCommand = startCommand({
      config: {
        ...DEFAULT_SIMULATION_CONFIG,
        executionCount: 0,
      },
    });

    await harness.coordinator.handle(invalidCommand);

    expect(harness.simulate).not.toHaveBeenCalled();
    expect(harness.insert).not.toHaveBeenCalled();
    expect(harness.finishRequest).toHaveBeenCalledWith(
      'a1b2c3d4-e5f6-4789-a012-123456789abc',
      'failed',
      'Execution count must be between 1 and 1,000.',
    );
    expect(harness.messages).toContainEqual(
      expect.objectContaining({
        type: RUNTIME_INTENTS.commandError,
        requestId: 'a1b2c3d4-e5f6-4789-a012-123456789abc',
      }),
    );
  });
});
