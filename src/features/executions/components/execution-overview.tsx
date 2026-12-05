import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatExecutionStatus } from '@/lib/observability-labels';
import type { Execution } from '@/domain/model';

interface ExecutionOverviewProps {
  readonly execution: Execution;
  readonly durationMs: number | undefined;
  readonly eventCount: number;
  readonly toolCallCount: number;
  readonly hasApprovalRequest: boolean;
  readonly canResolveApproval: boolean;
  readonly canResume: boolean;
  readonly pendingAction: boolean;
  readonly actionError: string | null;
  readonly onResolveApproval: (approved: boolean) => void;
  readonly onResume: () => void;
}

export function ExecutionOverview({
  execution,
  durationMs,
  eventCount,
  toolCallCount,
  hasApprovalRequest,
  canResolveApproval,
  canResume,
  pendingAction,
  actionError,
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
                {execution.status === 'cancelled'
                  ? 'The request was rejected. This execution is cancelled.'
                  : execution.status === 'completed'
                    ? 'The approved execution has resumed and completed.'
                    : execution.provider === 'groq' && execution.status === 'running'
                      ? 'Approval recorded. The agent is continuing execution.'
                      : 'No approval action is currently available.'}
              </p>
            ) : null}
            {actionError ? (
              <p role="alert" className="w-full text-xs text-destructive">
                {actionError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
