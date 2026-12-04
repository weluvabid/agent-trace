'use client';

import { useEffect, useState } from 'react';
import { ExecutionInspector } from '@/components/execution-inspector';
import { indexedDbExecutionRepository } from '@/persistence/repository';
import type { ExecutionViewModel, SimulationRecord } from '@/runtime/contracts';
import { reconstructTrace } from '@/trace-engine/reconstruct';

export function ExecutionInspectorRuntime({ executionId }: { readonly executionId: string }) {
  const [record, setRecord] = useState<SimulationRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    void indexedDbExecutionRepository
      .get(executionId)
      .then((value) => {
        if (cancelled) return;

        if (!value) {
          setError(
            'This execution does not exist in this browser workspace. It may have been created in another browser or its local data may have been cleared.',
          );

          return;
        }

        setRecord(value);
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setError(cause instanceof Error ? cause.message : 'Unable to load execution.');
      });

    return () => {
      cancelled = true;
    };
  }, [executionId]);

  if (error) {
    return (
      <div role="alert" className="mx-auto max-w-3xl p-8 text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!record) {
    return (
      <div role="status" className="mx-auto max-w-3xl p-8 text-sm text-muted-foreground">
        Loading persisted execution…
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
