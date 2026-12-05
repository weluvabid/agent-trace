'use client';

import type { ExecutionViewModel } from '@/runtime/contracts';
import { useEffect } from 'react';
import { toast } from 'sonner';
import type { ReconstructedTrace } from '@/domain/model';
import { ExecutionOverview } from '@/features/executions/components/execution-overview';
import { ExecutionTracePanel } from '@/features/executions/components/execution-trace-panel';
import { TraceIntegrityPanel } from '@/features/executions/components/trace-integrity-panel';
import { useExecutionInspector } from '@/features/executions/hooks/use-execution-inspector';

interface ExecutionInspectorProps {
  readonly scenario: ExecutionViewModel;
  readonly trace: ReconstructedTrace;
}

export function ExecutionInspector({ scenario, trace }: ExecutionInspectorProps) {
  const inspector = useExecutionInspector({
    execution: scenario.execution,
    events: trace.events,
  });

  useEffect(() => {
    if (inspector.actionError) toast.error(inspector.actionError);
  }, [inspector.actionError]);

  return (
    <main className="mx-auto max-w-screen-2xl space-y-5 p-4 sm:p-6 lg:p-8">
      <ExecutionOverview
        execution={inspector.execution}
        durationMs={inspector.durationMs}
        eventCount={inspector.currentTrace.events.length}
        toolCallCount={inspector.toolCallCount}
        hasApprovalRequest={inspector.hasApprovalRequest}
        approvalRejected={inspector.currentTrace.events.some(
          (event) =>
            event.type === 'approval_resolved' &&
            typeof event.payload === 'object' &&
            event.payload !== null &&
            'approved' in event.payload &&
            event.payload.approved === false,
        )}
        canResolveApproval={inspector.canResolveApproval}
        canResume={inspector.canResume}
        pendingAction={inspector.pendingAction}
        onResolveApproval={inspector.handleApproval}
        onResume={inspector.handleResume}
      />

      <section className="min-w-0 space-y-4">
        <ExecutionTracePanel
          trace={inspector.currentTrace}
          errorCount={inspector.errorCount}
          execution={inspector.execution}
          selectedEventId={inspector.selectedEventId}
          expandedEventId={inspector.expandedEventId}
          onSelectEvent={inspector.setSelectedEventId}
          onExpandEvent={(eventId, open) => inspector.setExpandedEventId(open ? eventId : null)}
        />
        <TraceIntegrityPanel trace={inspector.currentTrace} />
      </section>
    </main>
  );
}
