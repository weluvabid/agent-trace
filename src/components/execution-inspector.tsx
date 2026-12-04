'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CircleDot,
  Clock3,
  FileText,
  Search,
  ShieldCheck,
  UserRound,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { ExecutionViewModel, RuntimeMessage, SimulationRecord } from '@/runtime/contracts';
import type { Execution, ReconstructedTrace, TraceEvent } from '@/domain/model';
import { SimulationWorkerClient } from '@/runtime/worker-client';
import { indexedDbExecutionRepository } from '@/persistence/repository';
import { reconstructTrace } from '@/trace-engine/reconstruct';
import {
  formatDecision,
  formatExecutionStatus,
  formatRequestedAction,
  formatToolName,
  formatTraceEventType,
  formatTraceIssue,
} from '@/lib/observability-labels';

interface ExecutionInspectorProps {
  readonly scenario: ExecutionViewModel;
  readonly trace: ReconstructedTrace;
}

function formatTimestamp(timestamp: string): string {
  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return timestamp;
  }

  return new Intl.DateTimeFormat('en', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
    hour12: false,
  }).format(date);
}

function eventSummary(event: TraceEvent): string {
  const payload = event.payload;

  if (typeof payload !== 'object' || payload === null) {
    return String(payload);
  }

  if ('tool' in payload && typeof payload.tool === 'string') {
    return formatToolName(payload.tool);
  }

  if ('text' in payload && typeof payload.text === 'string') {
    return payload.text;
  }

  if ('code' in payload && typeof payload.code === 'string') {
    return payload.code;
  }

  if ('decision' in payload && typeof payload.decision === 'string') {
    return formatDecision(payload.decision);
  }

  if ('requestedAction' in payload && typeof payload.requestedAction === 'string') {
    return formatRequestedAction(payload.requestedAction);
  }

  return `${Object.keys(payload).length} payload field${Object.keys(payload).length === 1 ? '' : 's'}`;
}

export function ExecutionInspector({ scenario, trace }: ExecutionInspectorProps) {
  const [events, setEvents] = useState<readonly TraceEvent[]>(trace.events);
  const workerRef = useRef<SimulationWorkerClient | null>(null);
  const [execution, setExecution] = useState<Execution>(scenario.execution);
  const [pendingAction, setPendingAction] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState(trace.events[0]?.id ?? '');
  const [actionError, setActionError] = useState<string | null>(null);
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);

  useEffect(() => {
    const worker = new SimulationWorkerClient();

    workerRef.current = worker;
    const applyRecord = (record: SimulationRecord) => {
      setExecution(record.execution);
      setEvents(record.events);
      setSelectedEventId((current) =>
        record.events.some((event) => event.id === current)
          ? current
          : (record.events.at(-1)?.id ?? ''),
      );
      setPendingAction(false);
      setActionError(null);
    };
    const channel = new BroadcastChannel('agenttrace-workspace');
    const onWorkspaceUpdate = (event: MessageEvent<{ executionId?: string }>) => {
      if (event.data.executionId !== scenario.execution.id) return;

      void indexedDbExecutionRepository
        .get(scenario.execution.id)
        .then((record) => {
          if (record) applyRecord(record);
        })
        .catch((error: unknown) => {
          setActionError(error instanceof Error ? error.message : 'Unable to refresh execution.');
        });
    };

    channel.addEventListener('message', onWorkspaceUpdate);
    const unsubscribe = worker.subscribe((message: RuntimeMessage) => {
      if (
        message.type === 'execution.updated' &&
        message.record.execution.id === scenario.execution.id
      ) {
        applyRecord(message.record);
      } else if (message.type === 'command.error') {
        setPendingAction(false);
        setActionError(message.message);
      }
    });

    return () => {
      unsubscribe();
      channel.removeEventListener('message', onWorkspaceUpdate);
      channel.close();
      worker.dispose();
      workerRef.current = null;
    };
  }, [scenario.execution.id]);

  const currentTrace = useMemo(() => reconstructTrace({ events }), [events]);
  const eventsById = useMemo(
    () => new Map(currentTrace.events.map((event) => [event.id, event])),
    [currentTrace.events],
  );
  const selectedEvent = eventsById.get(selectedEventId) ?? currentTrace.events[0];
  const toolCallCount = currentTrace.events.filter((event) => event.type === 'tool_call').length;
  const errorCount = currentTrace.events.filter((event) => event.type === 'error').length;
  const hasIntegrityIssues = currentTrace.issues.length > 0 || currentTrace.gaps.length > 0;
  const durationMs = execution.completedAt
    ? Date.parse(execution.completedAt) - Date.parse(execution.startedAt)
    : undefined;
  const hasApprovalRequest = currentTrace.events.some(
    (event) => event.type === 'approval_requested',
  );
  const canResolveApproval = execution.status === 'waiting_approval' && hasApprovalRequest;
  const canResume =
    execution.status === 'running' &&
    currentTrace.events.some(
      (event) =>
        event.type === 'approval_resolved' &&
        typeof event.payload === 'object' &&
        event.payload !== null &&
        'approved' in event.payload &&
        event.payload.approved === true,
    );

  function handleApproval(approved: boolean): void {
    try {
      setPendingAction(true);
      workerRef.current?.send({
        type: 'approval.resolve',
        requestId: crypto.randomUUID(),
        executionId: execution.id,
        approved,
      });
    } catch (error) {
      setPendingAction(false);
      setActionError(error instanceof Error ? error.message : 'Unable to resolve approval.');
    }
  }

  function handleResume(): void {
    try {
      setPendingAction(true);
      workerRef.current?.send({
        type: 'simulation.resume',
        requestId: crypto.randomUUID(),
        executionId: execution.id,
      });
    } catch (error) {
      setPendingAction(false);
      setActionError(error instanceof Error ? error.message : 'Unable to resume execution.');
    }
  }

  const renderEventDetails = (event: TraceEvent | undefined) => (
    <>
      {event ? (
        <>
          <div className="mb-3 flex min-w-0 items-center gap-2">
            <CircleDot className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate text-sm font-medium">{formatTraceEventType(event.type)}</span>
            <span className="ml-auto truncate font-mono text-[10px] text-muted-foreground">
              {event.id}
            </span>
          </div>
          <Tabs defaultValue="payload">
            <TabsList className="w-full">
              <TabsTrigger value="payload" className="flex-1">
                Payload
              </TabsTrigger>
              <TabsTrigger value="metadata" className="flex-1">
                Metadata
              </TabsTrigger>
            </TabsList>
            <TabsContent value="payload" className="mt-3">
              <pre className="max-h-[min(420px,45dvh)] overflow-auto rounded-md border bg-card p-3 text-xs leading-6">
                <code>{JSON.stringify(event.payload, null, 2)}</code>
              </pre>
            </TabsContent>
            <TabsContent value="metadata" className="mt-3 space-y-3 text-xs">
              {[
                ['Event type', event.type],
                ['Event ID', event.id],
                ['Execution ID', event.executionId],
                ['Sequence', String(event.sequence)],
                ['Parent event', event.parentEventId ?? 'Root event'],
                ['Timestamp', event.timestamp],
                [
                  'Duration',
                  event.durationMs === undefined ? 'Not recorded' : `${event.durationMs} ms`,
                ],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4">
                  <span className="shrink-0 text-muted-foreground">{label}</span>
                  <span className="min-w-0 break-all text-right font-mono">{value}</span>
                </div>
              ))}
            </TabsContent>
          </Tabs>
        </>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Select an event to inspect its payload and metadata.
        </p>
      )}
    </>
  );

  const renderRuntimeContext = () => (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium">
        <Wrench className="size-3.5 text-muted-foreground" /> Runtime context
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Runtime</span>
        <span>AgentTrace Simulator</span>
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Errors</span>
        <span className="tabular-nums">{errorCount}</span>
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Source</span>
        <Badge variant="outline" className="text-[10px]">
          {scenario.execution.isSimulated ? 'Simulated' : 'Live provider'}
        </Badge>
      </div>
    </div>
  );

  const eventIcon = (event: TraceEvent) => {
    switch (event.type) {
      case 'input':
        return <UserRound aria-hidden="true" />;
      case 'planning':
      case 'reasoning_summary':
        return <Bot aria-hidden="true" />;
      case 'context_retrieval':
        return <Search aria-hidden="true" />;
      case 'tool_call':
      case 'tool_result':
        return <Wrench aria-hidden="true" />;
      case 'approval_requested':
      case 'approval_resolved':
        return <ShieldCheck aria-hidden="true" />;
      case 'output':
        return <CheckCircle2 aria-hidden="true" />;
      case 'error':
        return <AlertTriangle aria-hidden="true" />;
      default:
        return <FileText aria-hidden="true" />;
    }
  };

  return (
    <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Status', formatExecutionStatus(execution.status)],
          [
            'Duration',
            durationMs === undefined
              ? execution.status === 'cancelled' || execution.status === 'failed'
                ? execution.status
                : 'In progress'
              : `${durationMs.toLocaleString()} ms`,
          ],
          ['Events', String(currentTrace.events.length)],
          ['Tool calls', String(toolCallCount)],
        ].map(([label, value]) => (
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
                <Button onClick={() => handleApproval(true)} size="sm" disabled={pendingAction}>
                  Approve request
                </Button>
                <Button
                  onClick={() => handleApproval(false)}
                  size="sm"
                  variant="outline"
                  disabled={pendingAction}
                >
                  Reject request
                </Button>
              </>
            ) : null}
            {canResume ? (
              <Button onClick={handleResume} size="sm" disabled={pendingAction}>
                Resume execution
              </Button>
            ) : null}
            {!canResolveApproval && !canResume ? (
              <p className="text-sm text-muted-foreground">
                {execution.status === 'cancelled'
                  ? 'The request was rejected. This execution is cancelled.'
                  : execution.status === 'completed'
                    ? 'The approved execution has resumed and completed.'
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

      <section className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        <Card className="min-w-0 gap-0 overflow-hidden py-0">
          <CardHeader className="border-b py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm">Execution trace</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  Steps are ordered by logical sequence, not event arrival time.
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {currentTrace.events.length} events
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 p-3 sm:p-4">
            {currentTrace.events.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No valid trace events are available for this execution.
              </div>
            ) : (
              <Trace className="min-w-0">
                {currentTrace.events.map((event) => {
                  const selected = selectedEvent?.id === event.id;
                  const summary = eventSummary(event);

                  return (
                    <button
                      key={event.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setSelectedEventId(event.id);

                        if (window.matchMedia('(max-width: 1279px)').matches)
                          setMobileDetailsOpen(true);
                      }}
                      className={`block w-full min-w-0 rounded-md text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'bg-accent/70' : 'hover:bg-accent/40'}`}
                    >
                      <TraceLine
                        status={event.type === 'error' ? 'error' : undefined}
                        className="px-2 py-2.5"
                      >
                        <TraceIcon>{eventIcon(event)}</TraceIcon>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex min-w-0 items-center gap-2">
                            <TraceTitle className="min-w-0 flex-1">
                              {formatTraceEventType(event.type)}
                              {event.type === 'error' ? ' — Failed' : ''}
                            </TraceTitle>
                            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                              #{event.sequence}
                            </span>
                          </span>
                          {summary ? (
                            <TraceDescription className="line-clamp-2 break-words text-xs">
                              {summary}
                            </TraceDescription>
                          ) : null}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {formatTimestamp(event.timestamp)}
                        </span>
                      </TraceLine>
                    </button>
                  );
                })}
              </Trace>
            )}
          </CardContent>
        </Card>

        <div className="hidden min-w-0 space-y-4 xl:block">
          <Card className="min-w-0 gap-0 overflow-hidden py-0">
            <CardHeader className="border-b py-4">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm">Event inspector</CardTitle>
                {selectedEvent ? (
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    #{selectedEvent.sequence}
                  </Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="min-w-0 p-4">
              {renderEventDetails(selectedEvent)}
              <Separator className="my-4" />
              {renderRuntimeContext()}
            </CardContent>
          </Card>
          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm">Trace integrity</CardTitle>
                {hasIntegrityIssues ? (
                  <Badge variant="destructive" className="text-[10px]">
                    Attention required
                  </Badge>
                ) : (
                  <Badge variant="outline" className="border-emerald-900/70 text-emerald-400">
                    <CheckCircle2 className="size-3" /> Valid
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Sequence gaps</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {currentTrace.gaps.length}
                  </p>
                </div>
                <div className="rounded-md border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Integrity issues</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {currentTrace.issues.length}
                  </p>
                </div>
              </div>
              {currentTrace.gaps.map((gap) => (
                <div key={`${gap.fromSequence}-${gap.toSequence}`} className="flex gap-2 text-xs">
                  <Clock3 className="mt-0.5 size-3.5 shrink-0 text-amber-400" />
                  <span>
                    Missing sequence range{' '}
                    <span className="font-mono">
                      {gap.fromSequence}–{gap.toSequence}
                    </span>
                  </span>
                </div>
              ))}
              {currentTrace.issues.map((issue, index) => (
                <div
                  key={`${issue.code}-${issue.eventId}-${index}`}
                  className="flex min-w-0 gap-2 text-xs"
                >
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-400" />
                  <span className="min-w-0">
                    <span className="font-medium">{formatTraceIssue(issue.code)}</span>
                    <span className="mt-0.5 block break-words text-muted-foreground">
                      {issue.detail}
                    </span>
                  </span>
                </div>
              ))}
              {!hasIntegrityIssues ? (
                <p className="text-xs text-muted-foreground">
                  No sequence gaps or integrity violations were detected in this trace.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </section>

      <Sheet open={mobileDetailsOpen} onOpenChange={setMobileDetailsOpen}>
        <SheetContent
          side="bottom"
          className="h-[88dvh] overflow-y-auto rounded-t-xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] xl:hidden"
        >
          <SheetHeader className="px-0 pr-8">
            <SheetTitle>Event inspector</SheetTitle>
            <SheetDescription>
              Inspect the selected event&apos;s recorded payload and metadata.
            </SheetDescription>
          </SheetHeader>
          <div className="min-w-0 space-y-4">
            {renderEventDetails(selectedEvent)}
            <Separator />
            {renderRuntimeContext()}
          </div>
        </SheetContent>
      </Sheet>

      <Card className="gap-0 py-0 xl:hidden">
        <CardHeader className="border-b py-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm">Trace integrity</CardTitle>
            {hasIntegrityIssues ? (
              <Badge variant="destructive" className="text-[10px]">
                Attention required
              </Badge>
            ) : (
              <Badge variant="outline" className="border-emerald-900/70 text-emerald-400">
                <CheckCircle2 className="size-3" /> Valid
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-md border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Sequence gaps</p>
              <p className="mt-1 text-lg font-semibold tabular-nums">{currentTrace.gaps.length}</p>
            </div>
            <div className="rounded-md border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">Integrity issues</p>
              <p className="mt-1 text-lg font-semibold tabular-nums">
                {currentTrace.issues.length}
              </p>
            </div>
          </div>
          {currentTrace.gaps.map((gap) => (
            <p key={`${gap.fromSequence}-${gap.toSequence}`} className="text-xs">
              Missing sequence range{' '}
              <span className="font-mono">
                {gap.fromSequence}–{gap.toSequence}
              </span>
            </p>
          ))}
          {currentTrace.issues.map((issue, index) => (
            <p key={`${issue.code}-${issue.eventId}-${index}`} className="break-words text-xs">
              <span className="font-medium">{formatTraceIssue(issue.code)}</span> · {issue.detail}
            </p>
          ))}
          {!hasIntegrityIssues ? (
            <p className="text-xs text-muted-foreground">
              No sequence gaps or integrity violations were detected in this trace.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
