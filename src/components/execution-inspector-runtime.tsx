'use client';

import { useExecutionRecords } from '@/hooks/use-execution-records';
import { WORKSPACE_LABELS } from '@/config/labels';
import { ExecutionInspector } from '@/components/execution-inspector';
import type { ExecutionViewModel } from '@/runtime/contracts';
import { reconstructTrace } from '@/trace-engine/reconstruct';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect } from 'react';
import { toast } from 'sonner';

export function ExecutionInspectorRuntime({ executionId }: { readonly executionId: string }) {
  const { records, error, hydrated } = useExecutionRecords();
  const record = records.find((item) => item.execution.id === executionId) ?? null;
  const missing = hydrated && !record && !error;

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  if (!record && (error || missing)) {
    return (
      <div className="mx-auto w-full max-w-screen-2xl p-4 sm:p-6 lg:p-8">
        <p className="text-sm text-muted-foreground">
          {error ? 'Unable to load this execution.' : WORKSPACE_LABELS.executionNotFound}
        </p>
      </div>
    );
  }

  if (!hydrated || !record) {
    return (
      <div
        className="mx-auto w-full max-w-screen-2xl space-y-4 p-4 sm:p-6 lg:p-8"
        aria-label="Loading execution"
      >
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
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
