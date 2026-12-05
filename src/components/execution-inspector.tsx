'use client';

import type { ExecutionViewModel } from '@/runtime/contracts';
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

  return (
    <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
      <ExecutionOverview
        execution={inspector.execution}
        durationMs={inspector.durationMs}
        eventCount={inspector.currentTrace.events.length}
        toolCallCount={inspector.toolCallCount}
        hasApprovalRequest={inspector.hasApprovalRequest}
        canResolveApproval={inspector.canResolveApproval}
        canResume={inspector.canResume}
        pendingAction={inspector.pendingAction}
        actionError={inspector.actionError}
        onResolveApproval={inspector.handleApproval}
        onResume={inspector.handleResume}
      />

      <section className="min-w-0 space-y-4">
        <ExecutionTracePanel
          trace={inspector.currentTrace}
          errorCount={inspector.errorCount}
          isSimulated={inspector.execution.isSimulated}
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
