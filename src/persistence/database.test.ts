import 'fake-indexeddb/auto';

import { beforeEach, describe, expect, it } from 'vitest';
import type { TraceEvent } from '../domain/model';
import type { SimulationRecord } from '../runtime/contracts';
import {
  cancelExecutionsAfterPageUnload,
  claimSimulationRequest,
  failRunningExecutionAfterWorkerCrash,
  getSimulationRecord,
  heartbeatSimulationExecution,
  recoverStaleExecutions,
  saveSimulationRecord,
  updateSimulationRecord,
} from './database';
import { getWorkspaceDatabase } from './database-config';

function createRecord(id: string, overrides: Partial<SimulationRecord> = {}): SimulationRecord {
  return {
    execution: {
      id,
      agentVersionId: 'agent-v1',
      status: 'running',
      startedAt: '2026-12-05T00:00:00.000Z',
      isSimulated: true,
    },
    events: [],
    seed: 42,
    algorithmVersion: '1.0.0',
    configHash: 'config-hash',
    ...overrides,
  };
}

function createEvent(executionId: string, id: string, sequence: number): TraceEvent {
  return {
    id,
    executionId,
    sequence,
    timestamp: '2026-12-05T00:00:01.000Z',
    type: 'output',
    payload: { text: 'checkpoint' },
  };
}

describe('IndexedDB execution persistence', () => {
  beforeEach(async () => {
    const database = await getWorkspaceDatabase();
    const stores = [
      'executions',
      'traceEvents',
      'agents',
      'agentVersions',
      'simulationConfigs',
      'evaluationSuites',
      'evaluationResults',
      'simulationRequests',
    ] as const;
    const transaction = database.transaction([...stores], 'readwrite');

    await Promise.all(stores.map((store) => transaction.objectStore(store).clear()));
    await transaction.done;
  });

  it('refreshes a live worker lease without changing the trace', async () => {
    await saveSimulationRecord({
      ...createRecord('heartbeat-execution'),
      workerLease: { requestId: 'heartbeat-request', heartbeatAt: '2026-12-05T00:00:00.000Z' },
    });

    const updated = await heartbeatSimulationExecution(
      'heartbeat-execution',
      'heartbeat-request',
      '2026-12-05T00:01:00.000Z',
    );
    const record = await getSimulationRecord('heartbeat-execution');

    expect(updated).toBe(true);
    expect(record?.workerLease?.heartbeatAt).toBe('2026-12-05T00:01:00.000Z');
    expect(record?.events).toEqual([]);
  });

  it('does not refresh a lease owned by another request', async () => {
    await saveSimulationRecord({
      ...createRecord('heartbeat-owner'),
      workerLease: { requestId: 'owner-request', heartbeatAt: '2026-12-05T00:00:00.000Z' },
    });

    const updated = await heartbeatSimulationExecution(
      'heartbeat-owner',
      'different-request',
      '2026-12-05T00:01:00.000Z',
    );
    const record = await getSimulationRecord('heartbeat-owner');

    expect(updated).toBe(false);
    expect(record?.workerLease?.heartbeatAt).toBe('2026-12-05T00:00:00.000Z');
  });
  it('opens the shared schema with the required stores and trace indexes', async () => {
    const database = await getWorkspaceDatabase();

    expect(database.version).toBe(4);
    expect(Array.from(database.objectStoreNames)).not.toContain('simulationCheckpoints');
    expect(Array.from(database.objectStoreNames)).toEqual(
      expect.arrayContaining([
        'executions',
        'traceEvents',
        'agents',
        'agentVersions',
        'simulationConfigs',
        'evaluationSuites',
        'evaluationResults',
        'simulationRequests',
      ]),
    );

    const transaction = database.transaction('traceEvents', 'readonly');
    const indexes = transaction.store.indexNames;

    expect(indexes.contains('executionId')).toBe(true);
    expect(indexes.contains('eventId')).toBe(true);

    await transaction.done;
  });

  it('claims a request exactly once when concurrent callers race', async () => {
    const requestId = 'request-concurrent-claim';
    const [first, second] = await Promise.all([
      claimSimulationRequest(requestId),
      claimSimulationRequest(requestId),
    ]);

    expect([first.claimed, second.claimed].filter(Boolean)).toHaveLength(1);
    expect([first.claimed, second.claimed].filter((claimed) => !claimed)).toHaveLength(1);

    const existing = first.existing ?? second.existing;

    expect(existing).toMatchObject({
      id: requestId,
      status: 'running',
      executionIds: [],
    });
  });

  it('commits execution, trace events and request ownership atomically', async () => {
    const requestId = 'request-atomic-save';
    const record = createRecord('execution-atomic-save', {
      workerLease: {
        requestId,
        heartbeatAt: '2026-12-05T00:01:30.000Z',
      },
      events: [
        createEvent('execution-atomic-save', 'event-atomic-0', 0),
        createEvent('execution-atomic-save', 'event-atomic-1', 1),
      ],
    });

    await claimSimulationRequest(requestId);
    await saveSimulationRecord(record, requestId);

    const database = await getWorkspaceDatabase();
    const transaction = database.transaction(
      ['executions', 'traceEvents', 'simulationRequests'],
      'readonly',
    );
    const [persisted, events, request] = await Promise.all([
      transaction.objectStore('executions').get(record.execution.id),
      transaction.objectStore('traceEvents').index('executionId').getAll(record.execution.id),
      transaction.objectStore('simulationRequests').get(requestId),
    ]);

    await transaction.done;

    expect(persisted).toEqual(record);
    expect(events.map(({ event }) => event)).toEqual(record.events);
    expect(request?.executionIds).toEqual([record.execution.id]);
  });

  it('rolls back every write when a trace event violates the unique event ID index', async () => {
    const requestId = 'request-atomic-rollback';
    const executionId = 'execution-atomic-rollback';
    const sourceExecutionId = 'execution-event-id-owner';
    const sourceRecord = createRecord(sourceExecutionId, {
      execution: {
        id: sourceExecutionId,
        agentVersionId: 'agent-v1',
        status: 'completed',
        startedAt: '2026-12-05T00:00:00.000Z',
        completedAt: '2026-12-05T00:00:01.000Z',
        isSimulated: true,
      },
      events: [createEvent(sourceExecutionId, 'globally-unique-event-id', 0)],
    });
    const record = createRecord(executionId, {
      events: [createEvent(executionId, 'globally-unique-event-id', 0)],
    });

    await saveSimulationRecord(sourceRecord);
    await claimSimulationRequest(requestId);

    await expect(saveSimulationRecord(record, requestId)).rejects.toThrow();

    expect(await getSimulationRecord(executionId)).toBeUndefined();

    const database = await getWorkspaceDatabase();
    const transaction = database.transaction(['traceEvents', 'simulationRequests'], 'readonly');
    const [events, request] = await Promise.all([
      transaction.objectStore('traceEvents').index('executionId').getAll(executionId),
      transaction.objectStore('simulationRequests').get(requestId),
    ]);

    await transaction.done;

    expect(events).toHaveLength(0);
    expect(request?.status).toBe('running');
    expect(request?.executionIds).toEqual([]);
  });

  it('rejects invalid initial event sequences before persisting the record', async () => {
    const executionId = 'execution-invalid-initial-trace';
    const record = createRecord(executionId, {
      events: [createEvent(executionId, 'event-invalid-sequence', 1)],
    });

    await expect(saveSimulationRecord(record)).rejects.toThrow(/contiguous sequence numbers/);
    expect(await getSimulationRecord(executionId)).toBeUndefined();
  });

  it('enforces append-only events and terminal execution immutability', async () => {
    const executionId = 'execution-append-only';
    const initial = createRecord(executionId);

    await saveSimulationRecord(initial);

    const invalidAppend: SimulationRecord = {
      ...initial,
      events: [createEvent(executionId, 'event-invalid-sequence', 1)],
    };

    await expect(updateSimulationRecord(invalidAppend)).rejects.toThrow(
      /contiguous sequence numbers/,
    );
    expect(await getSimulationRecord(executionId)).toEqual(initial);

    const completed: SimulationRecord = {
      ...initial,
      execution: {
        ...initial.execution,
        status: 'completed',
        completedAt: '2026-12-05T00:00:02.000Z',
      },
    };

    await updateSimulationRecord(completed);

    await expect(
      updateSimulationRecord({
        ...completed,
        execution: { ...completed.execution, completedAt: '2026-12-05T00:00:03.000Z' },
      }),
    ).rejects.toThrow(/terminal and immutable/);

    expect(await getSimulationRecord(executionId)).toEqual(completed);
  });

  it('cancels running and approval-waiting executions after confirmed page unload', async () => {
    const runningRequestId = 'request-page-unload-running';
    const approvalRequestId = 'request-page-unload-approval';
    const runningId = 'execution-page-unload-running';
    const approvalId = 'execution-page-unload-approval';
    const now = '2026-12-06T10:00:00.000Z';

    await claimSimulationRequest(runningRequestId);
    await claimSimulationRequest(approvalRequestId);
    await saveSimulationRecord(
      createRecord(runningId, {
        workerLease: { requestId: runningRequestId, heartbeatAt: now },
        events: [createEvent(runningId, 'running-existing-event', 0)],
      }),
      runningRequestId,
    );
    await saveSimulationRecord(
      createRecord(approvalId, {
        execution: {
          ...createRecord(approvalId).execution,
          status: 'waiting_approval',
        },
        workerLease: { requestId: approvalRequestId, heartbeatAt: now },
        events: [createEvent(approvalId, 'approval-existing-event', 0)],
      }),
      approvalRequestId,
    );

    const result = await cancelExecutionsAfterPageUnload([runningId, approvalId], now);

    expect(result).toEqual({
      cancelledIds: [runningId, approvalId],
      pendingIds: [],
    });

    const running = await getSimulationRecord(runningId);
    const approval = await getSimulationRecord(approvalId);

    expect(running).toMatchObject({
      execution: { status: 'cancelled', completedAt: now },
      events: [
        { id: 'running-existing-event', sequence: 0 },
        {
          id: `${runningId}:cancelled-on-page-unload`,
          sequence: 1,
          payload: { code: 'SIMULATION_CANCELLED', retryable: false },
        },
      ],
    });
    expect(approval).toMatchObject({
      execution: { status: 'cancelled', completedAt: now },
      events: [
        { id: 'approval-existing-event', sequence: 0 },
        {
          id: `${approvalId}:cancelled-on-page-unload`,
          sequence: 1,
          payload: { code: 'SIMULATION_CANCELLED', retryable: false },
        },
      ],
    });
    expect(running?.workerLease).toBeUndefined();
    expect(approval?.workerLease).toBeUndefined();

    const database = await getWorkspaceDatabase();
    const transaction = database.transaction('simulationRequests', 'readonly');
    const requests = await Promise.all([
      transaction.store.get(runningRequestId),
      transaction.store.get(approvalRequestId),
    ]);

    await transaction.done;

    expect(requests).toEqual([
      expect.objectContaining({
        status: 'failed',
        error: expect.stringContaining('refreshed or closed'),
      }),
      expect.objectContaining({
        status: 'failed',
        error: expect.stringContaining('refreshed or closed'),
      }),
    ]);
  });

  it('recovers stale worker leases and finalizes the associated request', async () => {
    const requestId = 'request-stale-recovery';
    const executionId = 'execution-stale-recovery';
    const record = createRecord(executionId, {
      workerLease: {
        requestId,
        heartbeatAt: '2026-12-05T00:00:00.000Z',
      },
    });

    await claimSimulationRequest(requestId);
    await saveSimulationRecord(record, requestId);

    await expect(
      recoverStaleExecutions(Date.parse('2026-12-05T00:02:00.000Z'), 60_000),
    ).resolves.toBe(1);

    const recovered = await getSimulationRecord(executionId);

    expect(recovered?.execution.status).toBe('failed');
    expect(recovered?.workerLease).toBeUndefined();
    expect(recovered?.events[0]).toMatchObject({
      type: 'error',
      payload: { code: 'WORKER_INTERRUPTED' },
    });

    const database = await getWorkspaceDatabase();
    const transaction = database.transaction('simulationRequests', 'readonly');
    const request = await transaction.store.get(requestId);

    await transaction.done;

    expect(request?.status).toBe('failed');
  });

  it('finalizes a crashed execution and its request in one transaction', async () => {
    const requestId = 'request-worker-crash';
    const executionId = 'execution-worker-crash';
    const record = createRecord(executionId, {
      workerLease: {
        requestId,
        heartbeatAt: '2026-12-05T00:00:00.000Z',
      },
    });

    await claimSimulationRequest(requestId);
    await saveSimulationRecord(record, requestId);

    await expect(
      failRunningExecutionAfterWorkerCrash(
        executionId,
        'Worker terminated unexpectedly.',
        Date.parse('2026-12-05T00:01:00.000Z'),
      ),
    ).resolves.toBe(true);

    const recovered = await getSimulationRecord(executionId);

    expect(recovered?.execution.status).toBe('failed');
    expect(recovered?.workerLease).toBeUndefined();
    expect(recovered?.events).toHaveLength(1);
    expect(recovered?.events[0]).toMatchObject({
      type: 'error',
      payload: { code: 'WORKER_EXECUTION_FAILED' },
    });

    const database = await getWorkspaceDatabase();
    const transaction = database.transaction('simulationRequests', 'readonly');
    const request = await transaction.store.get(requestId);

    await transaction.done;

    expect(request).toMatchObject({
      status: 'failed',
      executionIds: [executionId],
    });
  });
});
