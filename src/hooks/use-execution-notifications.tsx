'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { useSimulationRuntime } from '@/hooks/use-simulation-runtime';
import { canManuallyResumeExecution } from '@/domain/approval';

type SimulationRuntime = ReturnType<typeof useSimulationRuntime>;

export function useExecutionNotifications(runtime: SimulationRuntime): void {
  const { activeExecutionId, cancelPending, cancelSimulation, records } = runtime;
  const notifiedExecutionRef = useRef<string | null>(null);
  const dismissedExecutionIdsRef = useRef(new Set<string>());
  const terminalNotifiedRef = useRef<string | null>(null);
  const approvalToastExecutionRef = useRef<string | null>(null);
  const approvalToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const executionId = activeExecutionId;
    const trackedExecutionId = executionId ?? notifiedExecutionRef.current;

    if (!trackedExecutionId) return;

    const record = records.find((item) => item.execution.id === trackedExecutionId);

    if (!record) return;

    const status = record.execution.status;
    const toastId = `execution-${trackedExecutionId}`;

    // Local approval is a separate step from resuming. Keep the execution paused
    // and don't present the running notification until the user resumes it.
    if (canManuallyResumeExecution(record.execution, record.events)) {
      toast.dismiss(toastId);

      return;
    }

    if (status === 'running' || status === 'waiting_approval') {
      if (dismissedExecutionIdsRef.current.has(trackedExecutionId)) return;

      notifiedExecutionRef.current = trackedExecutionId;
      const waiting = status === 'waiting_approval';

      if (waiting && approvalToastExecutionRef.current !== trackedExecutionId) {
        if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);

        approvalToastExecutionRef.current = trackedExecutionId;
        approvalToastTimerRef.current = setTimeout(() => {
          toast.dismiss(toastId);
          approvalToastTimerRef.current = null;
          approvalToastExecutionRef.current = null;
        }, 30_000);
      } else if (!waiting && approvalToastExecutionRef.current === trackedExecutionId) {
        if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);

        approvalToastTimerRef.current = null;
        approvalToastExecutionRef.current = null;
      }

      toast.custom(
        (id) => (
          <div className="flex w-[min(92vw,390px)] items-start gap-3 rounded-lg border bg-background p-4 text-foreground shadow-lg">
            {waiting ? (
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />
            ) : (
              <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">
                  {waiting ? 'Waiting for approval' : 'Execution running'}
                </p>
                <Badge variant={waiting ? 'outline' : 'secondary'}>
                  {waiting ? 'Approval' : 'Running'}
                </Badge>
              </div>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
                {trackedExecutionId}
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={cancelPending}
                  onClick={() => cancelSimulation(trackedExecutionId)}
                >
                  {waiting ? 'Cancel Task' : 'Cancel'}
                </Button>
                {waiting ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      toast.dismiss(id);
                      dismissedExecutionIdsRef.current.add(trackedExecutionId);

                      if (approvalToastTimerRef.current)
                        clearTimeout(approvalToastTimerRef.current);

                      approvalToastTimerRef.current = null;
                      approvalToastExecutionRef.current = null;
                    }}
                  >
                    Dismiss
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        ),
        {
          id: toastId,
          duration: Infinity,
          position: 'bottom-right',
          onDismiss: () => dismissedExecutionIdsRef.current.add(trackedExecutionId),
        },
      );

      return;
    }

    if (status !== 'completed' && status !== 'failed' && status !== 'cancelled') return;

    if (terminalNotifiedRef.current === trackedExecutionId) return;

    terminalNotifiedRef.current = trackedExecutionId;
    toast.dismiss(toastId);

    if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);

    approvalToastTimerRef.current = null;
    approvalToastExecutionRef.current = null;

    if (status === 'completed') {
      toast.success('Task completed', { duration: 3_000 });
    } else if (status === 'failed') {
      toast.error('Task failed', { duration: 6_000 });
    } else if (status === 'cancelled') {
      toast.message('Task cancelled', { duration: 3_000 });
    } else {
      return;
    }

    notifiedExecutionRef.current = null;
  }, [activeExecutionId, cancelPending, cancelSimulation, records]);

  useEffect(
    () => () => {
      if (approvalToastTimerRef.current) clearTimeout(approvalToastTimerRef.current);
    },
    [],
  );
}
