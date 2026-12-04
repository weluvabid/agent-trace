'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, CircleDot, Clock3, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

function eventTone(type: TraceEvent['type']): string {
  switch (type) {
    case 'error':
      return 'border-red-500 bg-red-500';
    case 'output':
      return 'border-emerald-500 bg-emerald-500';
    case 'approval_requested':
      return 'border-amber-500 bg-amber-500';
    default:
      return 'border-muted-foreground bg-card';
  }
}

function eventDepth(event: TraceEvent, eventsById: ReadonlyMap<string, TraceEvent>): number {
  let depth = 0;
  let parentId = event.parentEventId;
  const visited = new Set<string>([event.id]);

  while (parentId) {
    if (visited.has(parentId)) {
      break;
    }

    visited.add(parentId);
    const parent = eventsById.get(parentId);

    if (!parent) {
      break;
    }

    depth += 1;
    parentId = parent.parentEventId;
  }

  return Math.min(depth, 6);
}

export function ExecutionInspector({ scenario, trace }: ExecutionInspectorProps) {
  const [events, setEvents] = useState<readonly TraceEvent[]>(trace.events);
  const workerRef = useRef<SimulationWorkerClient | null>(null);
  const [execution, setExecution] = useState<Execution>(scenario.execution);
  const [pendingAction, setPendingAction] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState(trace.events[0]?.id ?? '');
  const [actionError, setActionError] = useState<string | null>(null);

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

      <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        <Card className="gap-0 overflow-hidden py-0">
          <CardHeader className="border-b py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm">Trace timeline</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ordered by logical sequence, not event arrival time
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {currentTrace.events.length} events
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {currentTrace.events.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No valid trace events are available for this execution.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {currentTrace.events.map((event, index) => {
                  const selected = selectedEvent?.id === event.id;
                  const depth = eventDepth(event, eventsById);

                  return (
                    <Button
                      key={event.id}
                      type="button"
                      variant="ghost"
                      aria-pressed={selected}
                      onClick={() => setSelectedEventId(event.id)}
                      className={`group flex w-full min-w-0 items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 ${selected ? 'bg-accent/70' : ''}`}
                    >
                      <span className="w-9 shrink-0 pt-0.5 text-right font-mono text-[11px] text-muted-foreground">
                        #{event.sequence}
                      </span>
                      <span className="relative flex w-4 shrink-0 justify-center self-stretch">
                        {index !== currentTrace.events.length - 1 ? (
                          <span className="absolute top-3 bottom-[-13px] w-px bg-border" />
                        ) : null}
                        <span
                          className={`relative mt-1 size-2.5 shrink-0 rounded-full border ${eventTone(event.type)}`}
                        />
                      </span>
                      <span
                        className="min-w-0 flex-1"
                        style={{ paddingInlineStart: `${depth * 14}px` }}
                      >
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium capitalize">
                            {formatTraceEventType(event.type)}
                          </span>
                          {event.type === 'error' ? (
                            <Badge variant="destructive" className="text-[10px]">
                              Error
                            </Badge>
                          ) : null}
                          {event.parentEventId ? (
                            <Badge variant="outline" className="text-[10px]">
                              Nested
                            </Badge>
                          ) : null}
                          <span className="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">
                            {formatTimestamp(event.timestamp)}
                          </span>
                        </span>
                        <span className="mt-1 block truncate text-xs text-muted-foreground">
                          {eventSummary(event)}
                        </span>
                      </span>
                      <ChevronRight
                        className={`mt-1 size-4 shrink-0 text-muted-foreground transition-transform ${selected ? 'translate-x-0.5' : 'opacity-0 group-hover:opacity-100'}`}
                      />
                    </Button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="gap-0 py-0">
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
            <CardContent className="p-4">
              {selectedEvent ? (
                <>
                  <div className="mb-3 flex min-w-0 items-center gap-2">
                    <CircleDot className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate text-sm font-medium capitalize">
                      {formatTraceEventType(selectedEvent.type)}
                    </span>
                    <span className="ml-auto truncate font-mono text-[10px] text-muted-foreground">
                      {selectedEvent.id}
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
                      <pre className="max-h-[420px] overflow-auto rounded-md border bg-card p-3 text-xs leading-6">
                        <code>{JSON.stringify(selectedEvent.payload, null, 2)}</code>
                      </pre>
                    </TabsContent>
                    <TabsContent value="metadata" className="mt-3 space-y-3 text-xs">
                      {[
                        ['Event type', selectedEvent.type],
                        ['Event ID', selectedEvent.id],
                        ['Execution ID', selectedEvent.executionId],
                        ['Sequence', String(selectedEvent.sequence)],
                        ['Parent event', selectedEvent.parentEventId ?? 'Root event'],
                        ['Timestamp', selectedEvent.timestamp],
                        [
                          'Duration',
                          selectedEvent.durationMs === undefined
                            ? 'Not recorded'
                            : `${selectedEvent.durationMs} ms`,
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
              <Separator className="my-4" />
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
    </main>
  );
}
