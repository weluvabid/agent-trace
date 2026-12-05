import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatExecutionStatus } from '@/lib/observability-labels';
import { CopyButton } from '@/components/copy-button';
import type { Execution } from '@/domain/model';

interface ExecutionOverviewProps {
  readonly execution: Execution;
  readonly durationMs: number | undefined;
  readonly eventCount: number;
  readonly toolCallCount: number;
  readonly hasApprovalRequest: boolean;
  readonly approvalRejected: boolean;
  readonly canResolveApproval: boolean;
  readonly canResume: boolean;
  readonly pendingAction: boolean;
  readonly onResolveApproval: (approved: boolean) => void;
  readonly onResume: () => void;
}

export function ExecutionOverview({
  execution,
  durationMs,
  eventCount,
  toolCallCount,
  hasApprovalRequest,
  approvalRejected,
  canResolveApproval,
  canResume,
  pendingAction,
  onResolveApproval,
  onResume,
}: ExecutionOverviewProps) {
  const metrics = [
    ['Status', formatExecutionStatus(execution.status)],
    [
      'Duration',
      durationMs === undefined
        ? execution.status === 'cancelled' || execution.status === 'failed'
          ? execution.status
          : 'In progress'
        : `${durationMs.toLocaleString()} ms`,
    ],
    ['Events', String(eventCount)],
    ['Tool calls', String(toolCallCount)],
  ];

  return (
    <>
      <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2">
        <span className="truncate font-mono text-sm text-muted-foreground">{execution.id}</span>
        <CopyButton value={execution.id} label="Execution ID" />
      </div>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, value]) => (
          <Card key={label} className="py-4">
            <CardContent>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-xl font-semibold capitalize tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      {hasApprovalRequest ? (
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm">Human approval</CardTitle>
              <Badge variant={execution.status === 'waiting_approval' ? 'outline' : 'secondary'}>
                {formatExecutionStatus(execution.status)}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Simulated approval lifecycle. Decisions are persisted to the same local execution
              record.
            </p>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2 p-4">
            {canResolveApproval ? (
              <>
                <Button onClick={() => onResolveApproval(true)} size="sm" disabled={pendingAction}>
                  Approve request
                </Button>
                <Button
                  onClick={() => onResolveApproval(false)}
                  size="sm"
                  variant="outline"
                  disabled={pendingAction}
                >
                  Reject request
                </Button>
              </>
            ) : null}
            {canResume ? (
              <Button onClick={onResume} size="sm" disabled={pendingAction}>
                Resume execution
              </Button>
            ) : null}
            {!canResolveApproval && !canResume ? (
              <p className="text-sm text-muted-foreground">
                {execution.status === 'completed'
                  ? approvalRejected
                    ? 'The request was rejected. The action was not performed.'
                    : 'The approval workflow is complete. See the trace for the recorded decision.'
                  : execution.status === 'cancelled'
                    ? 'The execution was stopped.'
                    : execution.provider === 'groq' && execution.status === 'running'
                      ? 'Approval recorded. The agent is continuing execution.'
                      : 'No approval action is currently available.'}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
