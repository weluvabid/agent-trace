/// <reference lib="webworker" />

import { WORKSPACE_CHANNEL } from '@/config/channels';
import { RUNTIME_INTENTS } from '@/config/intents';

import { SimulationCoordinator } from '../application/simulation/simulation-coordinator';
import {
  claimSimulationRequest,
  finishSimulationRequest,
  heartbeatSimulationExecution,
  indexedDbExecutionRepository,
} from '../persistence/repository';
import { withExecutionLock } from '../persistence/ownership';
import { putWorkspaceRecord } from '../persistence/workspace';
import { simulateExecution } from '../runtime/simulator';
import { executeGroqAgent } from '../runtime/groq-agent';
import type { RuntimeCommand, RuntimeMessage } from '../runtime/contracts';
import { runtimeCommandSchema } from '../runtime/protocol';

const scope = self as DedicatedWorkerGlobalScope;
const workspaceChannel = new BroadcastChannel(WORKSPACE_CHANNEL);

function post(message: RuntimeMessage): void {
  scope.postMessage(message);

  if (message.type === RUNTIME_INTENTS.executionUpdated) {
    workspaceChannel.postMessage({
      type: RUNTIME_INTENTS.executionUpdated,
      executionId: message.record.execution.id,
    });
  }
}

const coordinator = new SimulationCoordinator({
  claimRequest: claimSimulationRequest,
  finishRequest: finishSimulationRequest,
  repository: indexedDbExecutionRepository,
  heartbeatExecution: heartbeatSimulationExecution,
  withExecutionLock,
  putWorkspaceRecord,
  simulate: simulateExecution,
  simulateGroq: (input, config, executionId, signal, onEvent, requestApproval) =>
    executeGroqAgent({ input, config, executionId, signal, onEvent, requestApproval }),
  send: post,
  delay: (milliseconds): Promise<void> =>
    new Promise<void>((resolve) => scope.setTimeout(resolve, milliseconds)),
  now: () => new Date().toISOString(),
  createExecutionId: () => `ex_${crypto.randomUUID()}`,
});

workspaceChannel.addEventListener(
  'message',
  (event: MessageEvent<{ type?: string; executionIds?: readonly string[] }>) => {
    if (event.data?.type === 'workspace-stop-active-executions') {
      void coordinator.stopExecutions(event.data.executionIds ?? []).catch((error: unknown) => {
        post({
          type: RUNTIME_INTENTS.runtimeError,
          message: error instanceof Error ? error.message : 'Unable to stop active executions.',
        });
      });
    }
  },
);

scope.onmessage = (event: MessageEvent<RuntimeCommand>) => {
  const parsed = runtimeCommandSchema.safeParse(event.data);

  if (!parsed.success) {
    post({ type: RUNTIME_INTENTS.runtimeError, message: 'Malformed worker command.' });

    return;
  }

  const command: RuntimeCommand = parsed.data;

  void coordinator.handle(command).catch((error: unknown) => {
    post({
      type: RUNTIME_INTENTS.commandError,
      requestId: command.requestId,
      message: error instanceof Error ? error.message : 'Unknown worker error.',
    });
  });
};

post({ type: RUNTIME_INTENTS.runtimeReady });
