/** Stable identifiers shared by the application, main thread, and worker protocol. */
export const RUNTIME_INTENTS = {
  simulationStart: 'simulation.start',
  simulationCancel: 'simulation.cancel',
  approvalResolve: 'approval.resolve',
  simulationResume: 'simulation.resume',
  runtimeReady: 'runtime.ready',
  commandAccepted: 'command.accepted',
  cancelRequested: 'simulation.cancel_requested',
  executionUpdated: 'execution.updated',
  providerFallback: 'provider.fallback',
  simulationProgress: 'simulation.progress',
  commandError: 'command.error',
  runtimeError: 'runtime.error',
} as const;
