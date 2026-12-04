import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Check, ChevronRight, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { demoScenarios } from '@/demo/scenarios';
import { reconstructTrace } from '@/trace-engine/reconstruct';

export default async function ExecutionPage({
  params,
}: {
  params: Promise<{ executionId: string }>;
}) {
  const { executionId } = await params;
  const scenario = demoScenarios.find((item) => item.execution.id === executionId);

  if (!scenario) {
    notFound();
  }

  const reconstructed = reconstructTrace({ events: scenario.events });
  const selectedEvent = reconstructed.events.at(-1);

  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-3 border-b px-4 sm:px-6">
        <Button asChild variant="ghost" size="icon" aria-label="Back to executions">
          <Link href="/">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <span className="text-sm font-medium">Execution inspector</span>
        <Badge
          variant="outline"
          className={`ml-auto ${scenario.execution.status === 'completed' ? 'border-emerald-900/70 bg-emerald-950/40 text-emerald-400' : 'border-amber-900/70 bg-amber-950/40 text-amber-400'}`}
        >
          {scenario.execution.status.replaceAll('_', ' ')}
        </Badge>
      </header>
      <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
        <div>
          <div className="text-xs text-muted-foreground">EXECUTIONS / INSPECTOR</div>
          <h1 className="mt-1 font-mono text-xl font-semibold">{executionId}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {scenario.title} <span className="px-1">·</span> Simulated execution
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Status', scenario.execution.status.replace('_', ' ')],
            [
              'Duration',
              scenario.execution.completedAt
                ? `${Date.parse(scenario.execution.completedAt) - Date.parse(scenario.execution.startedAt)}ms`
                : 'Pending',
            ],
            ['Events', String(scenario.events.length)],
            [
              'Tool calls',
              String(scenario.events.filter((event) => event.type === 'tool_call').length),
            ],
          ].map(([label, value]) => (
            <Card key={label} className="py-4">
              <CardContent>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
              <CardTitle className="text-sm">Trace timeline</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {reconstructed.events.map((event, index) => (
                <div key={event.id} className="flex gap-3 border-b px-4 py-3 last:border-0">
                  <div className="flex w-14 shrink-0 items-start pt-0.5 font-mono text-[11px] text-muted-foreground">
                    #{event.sequence}
                  </div>
                  <div className="relative flex w-4 shrink-0 justify-center">
                    {index !== scenario.events.length - 1 && (
                      <span className="absolute top-3 h-full w-px bg-border" />
                    )}
                    <span
                      className={`relative mt-1 size-2.5 rounded-full border ${event.type === 'error' ? 'border-red-500 bg-red-500' : event.type === 'output' ? 'border-emerald-500 bg-emerald-500' : 'border-muted-foreground bg-card'}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{event.type.replaceAll('_', ' ')}</span>
                      <Badge variant="secondary" className="text-[10px]">
                        {event.type}
                      </Badge>
                      <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                        {event.timestamp}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {JSON.stringify(event.payload)}
                    </p>
                  </div>
                  <ChevronRight className="mt-1 size-4 text-muted-foreground" />
                </div>
              ))}
            </CardContent>
          </Card>
          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
              <CardTitle className="text-sm">Event inspector</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <Tabs defaultValue="payload">
                <TabsList className="w-full">
                  <TabsTrigger value="payload" className="flex-1">
                    Payload
                  </TabsTrigger>
                  <TabsTrigger value="metadata" className="flex-1">
                    Metadata
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="payload" className="mt-4">
                  <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                    <span>Selected event payload</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {selectedEvent?.type ?? '—'}
                    </Badge>
                  </div>
                  <pre className="overflow-x-auto rounded-md border bg-card p-3 text-xs leading-6">
                    <code>{JSON.stringify(selectedEvent?.payload ?? {}, null, 2)}</code>
                  </pre>
                </TabsContent>
                <TabsContent value="metadata" className="mt-4 space-y-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Event ID</span>
                    <span className="font-mono">{selectedEvent?.id ?? '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Sequence</span>
                    <span className="font-mono">{selectedEvent?.sequence ?? '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Parent</span>
                    <span className="font-mono">{selectedEvent?.parentEventId ?? '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Timestamp</span>
                    <span className="font-mono">{selectedEvent?.timestamp ?? '—'}</span>
                  </div>
                </TabsContent>
              </Tabs>
              <Separator className="my-4" />
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <Wrench className="size-3.5 text-muted-foreground" /> Runtime context
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Runtime</span>
                  <span>AgentTrace Simulator</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Errors</span>
                  <span>{scenario.events.filter((event) => event.type === 'error').length}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Trace integrity</span>
                  <span
                    className={`inline-flex items-center gap-1 ${reconstructed.issues.length === 0 && reconstructed.gaps.length === 0 ? 'text-emerald-400' : 'text-amber-400'}`}
                  >
                    <Check className="size-3" />{' '}
                    {reconstructed.issues.length === 0 && reconstructed.gaps.length === 0
                      ? 'Valid'
                      : 'Issues found'}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
