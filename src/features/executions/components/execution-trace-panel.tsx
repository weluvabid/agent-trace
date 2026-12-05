import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CircleDot,
  FileText,
  Search,
  ShieldCheck,
  UserRound,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CollapsibleCard } from '@/components/reui/c-collapsible-4';
import { CopyButton } from '@/components/copy-button';
import ReactMarkdown from 'react-markdown';
import type { Execution, ReconstructedTrace, TraceEvent } from '@/domain/model';
import { formatTraceEventType } from '@/lib/observability-labels';
import { formatTraceTimestamp, getTraceEventSummary } from '@/features/executions/trace-formatters';

interface ExecutionTracePanelProps {
  readonly trace: ReconstructedTrace;
  readonly errorCount: number;
  readonly execution: Pick<Execution, 'provider' | 'model' | 'isSimulated'>;
  readonly selectedEventId: string;
  readonly expandedEventId: string | null;
  readonly onSelectEvent: (eventId: string) => void;
  readonly onExpandEvent: (eventId: string, open: boolean) => void;
}

function getEventIcon(event: TraceEvent) {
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
}

function EventDetails({ event }: { readonly event: TraceEvent }) {
  const readableText = extractReadableText(event.payload);
  const metadata = [
    ['Event type', event.type],
    ['Event ID', event.id],
    ['Execution ID', event.executionId],
    ['Sequence', String(event.sequence)],
    ['Parent event', event.parentEventId ?? 'Root event'],
    ['Timestamp', event.timestamp],
    ['Duration', event.durationMs === undefined ? 'Not recorded' : `${event.durationMs} ms`],
  ];

  return (
    <>
      <div className="mb-3 flex min-w-0 items-center gap-2">
        <CircleDot className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm font-medium">{formatTraceEventType(event.type)}</span>
        <span className="ml-auto flex min-w-0 items-center gap-1">
          <span className="truncate font-mono text-xs text-muted-foreground">{event.id}</span>
          <CopyButton value={event.id} label="Event ID" />
        </span>
      </div>
      <Tabs defaultValue="payload">
        <TabsList className="w-fit max-w-full">
          <TabsTrigger value="payload">Payload</TabsTrigger>
          <TabsTrigger value="metadata">Metadata</TabsTrigger>
          {readableText ? <TabsTrigger value="text">Text</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="payload" className="mt-3">
          <div className="space-y-2">
            <div className="flex justify-end">
              <CopyButton value={JSON.stringify(event.payload, null, 2)} label="Payload" />
            </div>
            <pre className="max-h-[min(420px,45dvh)] overflow-auto rounded-md border bg-card p-3 text-xs leading-6">
              <code>{JSON.stringify(event.payload, null, 2)}</code>
            </pre>
          </div>
        </TabsContent>
        <TabsContent value="metadata" className="mt-3 space-y-3 text-xs">
          {metadata.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-4">
              <span className="shrink-0 text-muted-foreground">{label}</span>
              <span className="flex min-w-0 items-center gap-1">
                <span className="min-w-0 break-all text-right font-mono">{value}</span>
                {label.endsWith('ID') || (label === 'Parent event' && value !== 'Root event') ? (
                  <CopyButton value={value} label={label} />
                ) : null}
              </span>
            </div>
          ))}
        </TabsContent>
        {readableText ? (
          <TabsContent value="text" className="mt-3 space-y-2">
            <div className="flex justify-end">
              <CopyButton value={readableText} label="Text" />
            </div>
            <article className="prose prose-sm dark:prose-invert max-h-[min(420px,45dvh)] max-w-none overflow-auto break-words rounded-md border bg-card p-4">
              <ReactMarkdown>{readableText}</ReactMarkdown>
            </article>
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}

function extractReadableText(payload: unknown): string | null {
  if (typeof payload === 'string') {
    return payload.trim() || null;
  }

  if (typeof payload !== 'object' || payload === null) {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const candidates = [record.text, record.content, record.message, record.summary];
  const text = candidates.find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );

  return text?.trim() ?? null;
}

function RuntimeContext({
  errorCount,
  execution,
}: {
  readonly errorCount: number;
  readonly execution: Pick<Execution, 'provider' | 'model' | 'isSimulated'>;
}) {
  const isGroq = execution.provider === 'groq';
  const runtimeLabel = isGroq ? 'Groq inference' : 'AgentTrace Simulator';
  const sourceLabel = isGroq
    ? 'Groq'
    : execution.isSimulated
      ? 'Deterministic'
      : 'External provider';

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium">
        <Wrench className="size-3.5 text-muted-foreground" /> Runtime context
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Runtime</span>
        <span>{runtimeLabel}</span>
      </div>
      {execution.model ? (
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Model</span>
          <span className="font-mono">{execution.model}</span>
        </div>
      ) : null}
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Errors</span>
        <span className="tabular-nums">{errorCount}</span>
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Source</span>
        <Badge variant="outline" className="text-xs">
          {sourceLabel}
        </Badge>
      </div>
    </div>
  );
}

export function ExecutionTracePanel({
  trace,
  errorCount,
  execution,
  selectedEventId,
  expandedEventId,
  onSelectEvent,
  onExpandEvent,
}: ExecutionTracePanelProps) {
  return (
    <Card className="min-w-0 gap-0 overflow-visible py-0">
      <CardHeader className="border-b py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm">Execution trace</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Steps are ordered by logical sequence, not event arrival time.
            </p>
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            {trace.events.length} events
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="min-w-0 p-3 sm:p-4">
        {trace.events.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No valid trace events are available for this execution.
          </div>
        ) : (
          <div className="min-w-0">
            {trace.events.map((event) => {
              const open = expandedEventId === event.id;
              const selected = selectedEventId === event.id;
              const summary = getTraceEventSummary(event);
              const title = formatTraceEventType(event.type);

              return (
                <CollapsibleCard
                  key={event.id}
                  ariaLabel={`${title}, event ${event.sequence}`}
                  open={open}
                  onOpenChange={(nextOpen) => {
                    onSelectEvent(event.id);
                    onExpandEvent(event.id, nextOpen);
                  }}
                  header={
                    <div
                      className={`flex min-w-0 items-center gap-3 rounded-md transition-colors ${
                        selected ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      <span
                        className={`flex size-8 shrink-0 items-center justify-center rounded-md border ${
                          event.type === 'error'
                            ? 'border-destructive/30 text-destructive'
                            : 'border-border bg-background'
                        }`}
                        aria-hidden="true"
                      >
                        {getEventIcon(event)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {title}
                            {event.type === 'error' ? ' — Failed' : ''}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            #{event.sequence}
                          </span>
                        </span>
                        {summary ? (
                          <span className="line-clamp-2 break-words text-xs text-muted-foreground">
                            {summary}
                          </span>
                        ) : null}
                      </span>
                      <span className="hidden shrink-0 font-mono text-xs text-muted-foreground sm:block">
                        {formatTraceTimestamp(event.timestamp)}
                      </span>
                    </div>
                  }
                >
                  {open ? (
                    <div className="min-w-0 space-y-4 p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <CardTitle className="text-sm">Event inspector</CardTitle>
                        <Badge variant="secondary" className="font-mono text-xs">
                          #{event.sequence}
                        </Badge>
                      </div>
                      <EventDetails event={event} />
                      <Separator />
                      <RuntimeContext errorCount={errorCount} execution={execution} />
                    </div>
                  ) : null}
                </CollapsibleCard>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
