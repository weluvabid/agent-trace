'use client';

import { useExecutionRecords } from '@/hooks/use-execution-records';
import { WORKSPACE_LABELS } from '@/config/labels';
import { ExecutionInspector } from '@/components/execution-inspector';
import type { ExecutionViewModel } from '@/runtime/contracts';
import { reconstructTrace } from '@/trace-engine/reconstruct';

export function ExecutionInspectorRuntime({ executionId }: { readonly executionId: string }) {
  const { records, error, hydrated } = useExecutionRecords();
  const record = records.find((item) => item.execution.id === executionId) ?? null;
  const missing = hydrated && !record && !error;

  if (!record && (error || missing)) {
    return (
      <div role="alert" className="mx-auto max-w-3xl p-8 text-sm text-destructive">
        {error ?? WORKSPACE_LABELS.executionNotFound}
      </div>
    );
  }

  if (!hydrated || !record) {
    return (
      <div role="status" className="mx-auto max-w-3xl p-8 text-sm text-muted-foreground">
        {WORKSPACE_LABELS.loadingExecution}
      </div>
    );
  }

  const scenario: ExecutionViewModel = {
    id: record.execution.id,
    title: 'Generated local agent execution',
    description: `Seed ${record.seed} · Simulation algorithm ${record.algorithmVersion}`,
    execution: record.execution,
    events: record.events,
  };

  return (
    <ExecutionInspector scenario={scenario} trace={reconstructTrace({ events: record.events })} />
  );
}
